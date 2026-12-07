import type { SupabaseClient } from "@supabase/supabase-js";

import type { SyncTableName } from "../types";
import { RemoteUnavailableError, type Cursor, type RemoteRow, type SyncRemote, type Tombstone } from "../sync/remote";

type PgError = { message: string; code?: string; status?: number };

/** Network failure, timeout, paused project (5xx/520s) → treat the backend as unreachable. */
function raise(error: PgError | null, status?: number): void {
  if (!error) return;
  const s = status ?? error.status ?? 0;
  if (s === 0 || s >= 500 || /fetch|network|Failed to fetch|Load failed/i.test(error.message)) {
    throw new RemoteUnavailableError(error.message);
  }
  throw new Error(`${error.code ?? s}: ${error.message}`);
}

function keyset(at: Cursor | null): string | null {
  if (!at) return null;
  return at.id
    ? `synced_at.gt."${at.at}",and(synced_at.eq."${at.at}",id.gt."${at.id}")`
    : `synced_at.gte.${at.at}`;
}

export function createSupabaseRemote(client: SupabaseClient): SyncRemote {
  return {
    async upsert(table: SyncTableName, rows, { ignoreDuplicates }) {
      if (rows.length === 0) return;
      const { error, status } = await client.from(table).upsert(rows, { onConflict: "id", ignoreDuplicates });
      raise(error, status);
    },

    async delete(table, ids) {
      if (ids.length === 0) return;
      const { error, status } = await client.from(table).delete().in("id", ids);
      raise(error, status);
    },

    async pull(table, since, limit) {
      let q = client.from(table).select("*").order("synced_at").order("id").limit(limit);
      const filter = keyset(since);
      if (filter) q = since?.id ? q.or(filter) : q.gte("synced_at", since!.at);
      const { data, error, status } = await q;
      raise(error, status);
      return (data ?? []) as RemoteRow[];
    },

    async pullTombstones(since, limit) {
      let q = client
        .from("sync_tombstones")
        .select("id, table_name, row_id, synced_at")
        .order("synced_at")
        .order("id")
        .limit(limit);
      const filter = keyset(since);
      if (filter) q = since?.id ? q.or(filter) : q.gte("synced_at", since!.at);
      const { data, error, status } = await q;
      raise(error, status);
      return (data ?? []) as Tombstone[];
    },
  };
}
