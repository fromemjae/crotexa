import type { Table } from "dexie";

import { nowIso } from "@/lib/time";

import { LOCAL_CASCADE } from "../sync/tables";
import type { OutboxEntry, SyncTableName } from "../types";
import { db as defaultDb, type CortexaDB } from "./db";

/**
 * The only way screens change data. Each call writes the row(s) AND the matching outbox
 * entries in one IndexedDB transaction, so a change can never be saved without being queued
 * for sync (or queued without being saved).
 */

type Row = { id: string } & Record<string, unknown>;

const listeners = new Set<() => void>();
/** Notified after every local write (the sync controller debounces a push). */
export function onLocalWrite(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn());

function tableOf(database: CortexaDB, name: SyncTableName): Table<Row, string> {
  return database.table(name) as Table<Row, string>;
}

function outboxEntry(table: SyncTableName, op: OutboxEntry["op"], row: Row | null, id: string): OutboxEntry {
  return { table, op, row_id: id, payload: row, created_at: nowIso(), attempts: 0, last_error: null };
}

export async function putRows<T extends Row>(table: SyncTableName, rows: T[], database: CortexaDB = defaultDb) {
  if (rows.length === 0) return;
  await database.transaction("rw", [database.table(table), database.outbox], async () => {
    await tableOf(database, table).bulkPut(rows);
    await database.outbox.bulkAdd(rows.map((r) => outboxEntry(table, "upsert", r, r.id)));
  });
  notify();
}

/**
 * Writes rows to several tables in ONE transaction (e.g. a flashcard's new schedule plus its
 * review log), each with its outbox entry. Either everything is saved and queued, or nothing.
 */
export async function putBatch(entries: { table: SyncTableName; rows: Row[] }[], database: CortexaDB = defaultDb) {
  const live = entries.filter((e) => e.rows.length);
  if (!live.length) return;
  const tables = [...new Set(live.map((e) => e.table))].map((t) => database.table(t));
  await database.transaction("rw", [...tables, database.outbox], async () => {
    for (const e of live) {
      await tableOf(database, e.table).bulkPut(e.rows);
      await database.outbox.bulkAdd(e.rows.map((r) => outboxEntry(e.table, "upsert", r, r.id)));
    }
  });
  notify();
}

/** Patches an existing row, bumping updated_at. Returns the new row, or null if missing. */
export async function patchRow<T extends Row>(
  table: SyncTableName,
  id: string,
  patch: Partial<T>,
  database: CortexaDB = defaultDb,
): Promise<T | null> {
  let next: T | null = null;
  await database.transaction("rw", [database.table(table), database.outbox], async () => {
    const current = (await tableOf(database, table).get(id)) as T | undefined;
    if (!current) return;
    next = { ...current, ...patch, updated_at: nowIso() };
    await tableOf(database, table).put(next);
    await database.outbox.add(outboxEntry(table, "upsert", next, id));
  });
  if (next) notify();
  return next;
}

/** Collects (table, id) pairs of a row and everything under it, mirroring ON DELETE CASCADE. */
async function collectCascade(
  database: CortexaDB,
  table: SyncTableName,
  ids: string[],
  out: Map<SyncTableName, Set<string>>,
) {
  if (ids.length === 0) return;
  const set = out.get(table) ?? new Set<string>();
  ids.forEach((id) => set.add(id));
  out.set(table, set);
  for (const child of LOCAL_CASCADE[table] ?? []) {
    const childIds = (await tableOf(database, child.table).where(child.fk).anyOf(ids).primaryKeys()) as string[];
    await collectCascade(database, child.table, childIds, out);
  }
}

/**
 * Deletes a row and its local descendants. Only the parent delete is queued: the server's
 * ON DELETE CASCADE removes children. Pending outbox upserts for removed rows are dropped,
 * so a push never tries to re-create a child whose parent is gone.
 */
export async function deleteRowCascade(table: SyncTableName, id: string, database: CortexaDB = defaultDb) {
  await database.transaction("rw", database.tables, async () => {
    const doomed = new Map<SyncTableName, Set<string>>();
    await collectCascade(database, table, [id], doomed);
    const doomedIds = new Set<string>();
    for (const [t, ids] of doomed) {
      await tableOf(database, t).bulkDelete([...ids]);
      ids.forEach((x) => doomedIds.add(x));
    }
    await database.outbox.filter((e) => doomedIds.has(e.row_id)).delete();
    await database.outbox.add(outboxEntry(table, "delete", null, id));
  });
  notify();
}

/** Applies a delete that came from the server (tombstone): local only, nothing queued. */
export async function applyRemoteDelete(table: SyncTableName, id: string, database: CortexaDB = defaultDb) {
  const doomed = new Map<SyncTableName, Set<string>>();
  await database.transaction("rw", database.tables, async () => {
    await collectCascade(database, table, [id], doomed);
    for (const [t, ids] of doomed) await tableOf(database, t).bulkDelete([...ids]);
  });
}
