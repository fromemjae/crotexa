import type { SyncTableName } from "../types";

export type RemoteRow = { id: string; synced_at: string } & Record<string, unknown>;
export type Tombstone = { id: number; table_name: SyncTableName; row_id: string; synced_at: string };
export type Cursor = { at: string; id: string };

/**
 * What the sync engine needs from a backend. Implemented for Supabase in
 * src/data/remote/supabaseRemote.ts and by an in-memory fake in tests.
 */
export interface SyncRemote {
  upsert(table: SyncTableName, rows: Record<string, unknown>[], opts: { ignoreDuplicates: boolean }): Promise<void>;
  delete(table: SyncTableName, ids: string[]): Promise<void>;
  /** Rows with (synced_at, id) > cursor, ordered by synced_at then id. */
  pull(table: SyncTableName, since: Cursor | null, limit: number): Promise<RemoteRow[]>;
  pullTombstones(since: Cursor | null, limit: number): Promise<Tombstone[]>;
}

/** Thrown for network/5xx failures: the backend is unreachable or paused, not a data error. */
export class RemoteUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RemoteUnavailableError";
  }
}
