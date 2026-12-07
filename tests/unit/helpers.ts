import { CortexaDB } from "@/data/local/db";
import type { Cursor, RemoteRow, SyncRemote, Tombstone } from "@/data/sync/remote";
import type { SyncTableName } from "@/data/types";

let n = 0;
/** A fresh, isolated IndexedDB (fake-indexeddb) per test. */
export function freshDb(): CortexaDB {
  n += 1;
  return new CortexaDB(`test-${n}-${Math.random().toString(36).slice(2)}`);
}

/** In-memory backend that behaves like the Supabase schema's sync triggers. */
export class FakeRemote implements SyncRemote {
  tables = new Map<SyncTableName, Map<string, RemoteRow>>();
  tombstones: Tombstone[] = [];
  calls: { op: string; table: string; count: number; ignoreDuplicates?: boolean }[] = [];
  failNext: Error | null = null;
  private clock = Date.parse("2026-12-01T00:00:00Z");

  private tick() {
    this.clock += 1000;
    return new Date(this.clock).toISOString().replace("Z", "+00:00"); // Postgres-style offset
  }
  table(name: SyncTableName) {
    if (!this.tables.has(name)) this.tables.set(name, new Map());
    return this.tables.get(name)!;
  }
  private maybeFail() {
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
  }
  /** Simulates another device writing directly to the server. */
  serverWrite(table: SyncTableName, row: Record<string, unknown>) {
    this.table(table).set(row.id as string, { ...row, synced_at: this.tick() } as RemoteRow);
  }
  serverDelete(table: SyncTableName, id: string) {
    this.table(table).delete(id);
    this.tombstones.push({ id: this.tombstones.length + 1, table_name: table, row_id: id, synced_at: this.tick() });
  }

  async upsert(table: SyncTableName, rows: Record<string, unknown>[], opts: { ignoreDuplicates: boolean }) {
    this.maybeFail();
    this.calls.push({ op: "upsert", table, count: rows.length, ignoreDuplicates: opts.ignoreDuplicates });
    const t = this.table(table);
    for (const r of rows) {
      const existing = t.get(r.id as string);
      if (existing && opts.ignoreDuplicates) continue;
      if (existing && Date.parse(String(r.updated_at)) < Date.parse(String(existing.updated_at))) continue; // lww_guard
      t.set(r.id as string, { ...r, synced_at: this.tick() } as RemoteRow);
    }
  }
  async delete(table: SyncTableName, ids: string[]) {
    this.maybeFail();
    this.calls.push({ op: "delete", table, count: ids.length });
    ids.forEach((id) => this.serverDelete(table, id));
  }
  private after<T extends { synced_at: string; id: string | number }>(rows: T[], since: Cursor | null, limit: number) {
    return rows
      .filter((r) => {
        if (!since) return true;
        const a = Date.parse(r.synced_at);
        const b = Date.parse(since.at);
        return since.id ? a > b || (a === b && String(r.id) > since.id) : a >= b;
      })
      .sort((x, y) => Date.parse(x.synced_at) - Date.parse(y.synced_at) || String(x.id).localeCompare(String(y.id)))
      .slice(0, limit);
  }
  async pull(table: SyncTableName, since: Cursor | null, limit: number) {
    this.maybeFail();
    return this.after([...this.table(table).values()], since, limit);
  }
  async pullTombstones(since: Cursor | null, limit: number) {
    this.maybeFail();
    return this.after(this.tombstones, since, limit);
  }
}
