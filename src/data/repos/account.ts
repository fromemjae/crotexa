import { db, USER_TABLES, type CortexaDB } from "../local/db";
import { LOCAL_USER_ID } from "../types";
import type { OutboxEntry, SyncTableName } from "../types";
import { nowIso } from "@/lib/time";

/**
 * Moves rows created before signing in (user_id = "local") to the signed-in account and
 * queues them for upload. Runs once per sign-in; a no-op when nothing is local.
 */
export async function claimLocalData(userId: string, database: CortexaDB = db): Promise<number> {
  let claimed = 0;
  await database.transaction("rw", database.tables, async () => {
    for (const name of USER_TABLES) {
      if (name === "profiles") continue;
      const table = database.table(name);
      const rows = await table.where("user_id").equals(LOCAL_USER_ID).toArray();
      if (rows.length === 0) continue;
      const now = nowIso();
      const next = rows.map((r) => ({ ...r, user_id: userId, updated_at: "updated_at" in r ? now : undefined }));
      for (const r of next) if (r.updated_at === undefined) delete r.updated_at;
      await table.bulkPut(next);
      // Replace any queued entries (they carried the "local" user id) with fresh ones.
      const ids = new Set(rows.map((r) => r.id as string));
      await database.outbox.filter((e) => e.table === name && ids.has(e.row_id)).delete();
      const entries: OutboxEntry[] = next.map((r) => ({
        table: name as SyncTableName,
        op: "upsert",
        row_id: r.id as string,
        payload: r,
        created_at: now,
        attempts: 0,
        last_error: null,
      }));
      await database.outbox.bulkAdd(entries);
      claimed += rows.length;
    }
  });
  return claimed;
}

/** Meta keys that belong to the account rather than the device. */
const ACCOUNT_META = ["sync.", "seed.", "byok.", "gen.", "push.", "ready.", "onboarding.", "shared."];

/** Wipes every local copy of user data (sign-out). Theme and device settings survive. */
export async function wipeLocalData(database: CortexaDB = db): Promise<void> {
  await database.transaction("rw", database.tables, async () => {
    for (const name of USER_TABLES) await database.table(name).clear();
    await database.outbox.clear();
    await database.meta.filter((m) => ACCOUNT_META.some((p) => m.key.startsWith(p))).delete();
  });
}
