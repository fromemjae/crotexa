import { SYNC_CONFIG } from "@/config/sync";

import { getMeta, setMeta, type CortexaDB } from "../local/db";
import { applyRemoteDelete } from "../local/mutations";
import type { OutboxEntry, SyncTableName } from "../types";
import { RemoteUnavailableError, type Cursor, type SyncRemote } from "./remote";
import { SYNC_TABLES, TABLE_ORDER, strategyOf } from "./tables";

/**
 * Outbox push + cursor pull (plan §11).
 *  - Push: coalesce the outbox to the latest change per row, upsert parents before children,
 *    then deletes. Append-only tables insert with ignore-duplicates.
 *  - Pull: per-table keyset pagination on (synced_at, id), merging with last-write-wins on
 *    updated_at; then server tombstones (deletes incl. cascades from other devices).
 */

export type SyncResult = { pushed: number; pulled: number; deleted: number };

const CURSOR_KEY = (t: string) => `sync.cursor.${t}`;
const TOMBSTONE_CURSOR = "sync.cursor.__tombstones";
export const LAST_SYNC_KEY = "sync.lastSyncedAt";

/** Fields the server owns and the client never sends. */
function toRemotePayload(table: SyncTableName, row: Record<string, unknown>): Record<string, unknown> {
  const { synced_at, ...rest } = row;
  if (table === "profiles") delete rest.user_id;
  return rest;
}

/** Compares timestamps as instants (server sends "+00:00", the client writes "Z"). */
export function isNewer(a: unknown, b: unknown): boolean {
  return Date.parse(String(a)) > Date.parse(String(b));
}

function withOverlap(c: Cursor | null): Cursor | null {
  if (!c) return null;
  return { at: new Date(new Date(c.at).getTime() - SYNC_CONFIG.pullOverlapMs).toISOString(), id: "" };
}

export class SyncEngine {
  private running: Promise<SyncResult> | null = null;
  /** Someone asked for a sync while one was running. */
  private again = false;

  constructor(
    private readonly db: CortexaDB,
    private readonly remote: SyncRemote,
  ) {}

  pendingCount(): Promise<number> {
    return this.db.outbox.count();
  }

  /**
   * Runs push then pull. Callers share one run at a time, but a run already under way may be past
   * its push, so a call during it adds one more pass: when the promise settles, everything queued
   * before the call has been tried (reconnecting mid-run and signing out rely on this).
   */
  sync(): Promise<SyncResult> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.passes().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async passes(): Promise<SyncResult> {
    const total: SyncResult = { pushed: 0, pulled: 0, deleted: 0 };
    do {
      this.again = false;
      try {
        total.pushed += await this.push();
        const { pulled, deleted } = await this.pull();
        total.pulled += pulled;
        total.deleted += deleted;
        await setMeta(LAST_SYNC_KEY, new Date().toISOString(), this.db);
      } catch (err) {
        if (!this.again) throw err; // asked again since (e.g. back online): that pass decides
      }
    } while (this.again);
    return total;
  }

  async push(): Promise<number> {
    const entries = await this.db.outbox.orderBy("seq").toArray();
    if (entries.length === 0) return 0;

    // Latest entry per (table,row) wins; remember every seq it supersedes.
    const latest = new Map<string, { entry: OutboxEntry; seqs: number[] }>();
    for (const e of entries) {
      const key = `${e.table}:${e.row_id}`;
      const prev = latest.get(key);
      latest.set(key, { entry: e, seqs: [...(prev?.seqs ?? []), e.seq!] });
    }
    const items = [...latest.values()];
    const upserts = items.filter((i) => i.entry.op === "upsert");
    const deletes = items.filter((i) => i.entry.op === "delete");

    const byTable = (list: typeof items) => {
      const m = new Map<SyncTableName, typeof items>();
      for (const i of list) m.set(i.entry.table, [...(m.get(i.entry.table) ?? []), i]);
      return m;
    };

    let pushed = 0;
    const upsertGroups = [...byTable(upserts)].sort((a, b) => TABLE_ORDER[a[0]] - TABLE_ORDER[b[0]]);
    for (const [table, group] of upsertGroups) {
      for (let i = 0; i < group.length; i += SYNC_CONFIG.pushBatchSize) {
        const batch = group.slice(i, i + SYNC_CONFIG.pushBatchSize);
        // Send the row as it is now (newest local state); fall back to the queued snapshot.
        const rows = await Promise.all(
          batch.map(async (b) => ((await this.db.table(table).get(b.entry.row_id)) ?? b.entry.payload) as Record<string, unknown>),
        );
        await this.attempt(batch, () =>
          this.remote.upsert(
            table,
            rows.filter(Boolean).map((r) => toRemotePayload(table, r)),
            { ignoreDuplicates: strategyOf(table) === "append" },
          ),
        );
        pushed += batch.length;
      }
    }

    const deleteGroups = [...byTable(deletes)].sort((a, b) => TABLE_ORDER[b[0]] - TABLE_ORDER[a[0]]);
    for (const [table, group] of deleteGroups) {
      await this.attempt(group, () => this.remote.delete(table, group.map((g) => g.entry.row_id)));
      pushed += group.length;
    }
    return pushed;
  }

  /** Runs one remote call; clears its outbox entries on success, records the error otherwise. */
  private async attempt(batch: { entry: OutboxEntry; seqs: number[] }[], call: () => Promise<void>) {
    const seqs = batch.flatMap((b) => b.seqs);
    try {
      await call();
      await this.db.outbox.bulkDelete(seqs);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.db.outbox
        .where("seq")
        .anyOf(seqs)
        .modify((e) => {
          e.attempts += 1;
          e.last_error = message.slice(0, 500);
        });
      throw err instanceof RemoteUnavailableError ? err : new Error(`Push failed: ${message}`);
    }
  }

  async pull(): Promise<{ pulled: number; deleted: number }> {
    let pulled = 0;
    for (const { name, strategy } of SYNC_TABLES) {
      let cursor = withOverlap(await getMeta<Cursor | null>(CURSOR_KEY(name), null, this.db));
      for (;;) {
        const rows = await this.remote.pull(name, cursor, SYNC_CONFIG.pullPageSize);
        if (rows.length === 0) break;
        await this.merge(name, strategy, rows);
        pulled += rows.length;
        const last = rows[rows.length - 1]!;
        cursor = { at: last.synced_at, id: last.id };
        await setMeta(CURSOR_KEY(name), cursor, this.db);
        if (rows.length < SYNC_CONFIG.pullPageSize) break;
      }
    }

    let deleted = 0;
    let tCursor = withOverlap(await getMeta<Cursor | null>(TOMBSTONE_CURSOR, null, this.db));
    for (;;) {
      const stones = await this.remote.pullTombstones(tCursor, SYNC_CONFIG.pullPageSize);
      if (stones.length === 0) break;
      for (const s of stones) {
        if (await this.db.table(s.table_name).get(s.row_id)) {
          await applyRemoteDelete(s.table_name, s.row_id, this.db);
          deleted += 1;
        }
      }
      const last = stones[stones.length - 1]!;
      tCursor = { at: last.synced_at, id: String(last.id) };
      await setMeta(TOMBSTONE_CURSOR, tCursor, this.db);
      if (stones.length < SYNC_CONFIG.pullPageSize) break;
    }
    return { pulled, deleted };
  }

  private async merge(table: SyncTableName, strategy: "lww" | "append", rows: Record<string, unknown>[]) {
    const t = this.db.table(table);
    await this.db.transaction("rw", [t, this.db.outbox], async () => {
      if (strategy === "append") {
        await t.bulkPut(rows);
        return;
      }
      for (const remote of rows) {
        const id = remote.id as string;
        const local = (await t.get(id)) as Record<string, unknown> | undefined;
        if (local && isNewer(local.updated_at, remote.updated_at)) continue; // local is newer
        await t.put(remote);
        // A queued local edit older than the server row would be rejected anyway: drop it.
        await this.db.outbox
          .where("row_id")
          .equals(id)
          .filter((e) => e.op === "upsert" && e.table === table)
          .delete();
      }
    });
  }
}
