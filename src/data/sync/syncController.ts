import { SYNC_CONFIG } from "@/config/sync";
import { isOnline, onReconnect } from "@/lib/platform/network";

import { db, getMeta } from "../local/db";
import { onLocalWrite } from "../local/mutations";
import { supabase } from "../remote/supabase";
import { createSupabaseRemote } from "../remote/supabaseRemote";
import { RemoteUnavailableError } from "./remote";
import { LAST_SYNC_KEY, SyncEngine } from "./syncEngine";
import { syncStatus } from "./syncStatus";

/**
 * Drives the sync engine: on start, after local writes (debounced), on reconnect / app focus,
 * and on an interval. Only runs while signed in; otherwise the badge reads "local-only".
 */
const engine = supabase ? new SyncEngine(db, createSupabaseRemote(supabase)) : null;

let active = false;
let debounce: ReturnType<typeof setTimeout> | null = null;
let stopFns: (() => void)[] = [];

async function refreshPending() {
  syncStatus.set({ pending: await db.outbox.count() });
}

export async function syncNow(): Promise<void> {
  await refreshPending();
  if (!engine || !active) {
    syncStatus.set({ phase: "local-only" });
    return;
  }
  if (!isOnline()) {
    syncStatus.set({ phase: "offline" });
    return;
  }
  syncStatus.set({ phase: "syncing" });
  try {
    await engine.sync();
    const pending = await db.outbox.count();
    syncStatus.set({
      phase: pending ? "pending" : "synced",
      pending,
      lastSyncedAt: await getMeta<string | null>(LAST_SYNC_KEY, null),
      lastError: null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    syncStatus.set({ phase: err instanceof RemoteUnavailableError ? "offline" : "error", lastError: message });
    await refreshPending();
  }
}

function scheduleSoon() {
  void refreshPending();
  if (!active) return;
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), SYNC_CONFIG.pushDebounceMs);
}

/** Starts background sync for a signed-in user. Returns once the first sync has settled. */
export async function startSync(): Promise<void> {
  stopSync();
  active = Boolean(engine);
  const timer = setInterval(() => void syncNow(), SYNC_CONFIG.intervalMs);
  stopFns = [onLocalWrite(scheduleSoon), onReconnect(() => void syncNow()), () => clearInterval(timer)];
  syncStatus.set({ lastSyncedAt: await getMeta<string | null>(LAST_SYNC_KEY, null) });
  await syncNow();
}

/** Stops background sync (signed out / local-only); keeps tracking the pending count. */
export function stopSync(): void {
  active = false;
  stopFns.forEach((fn) => fn());
  if (debounce) clearTimeout(debounce);
  stopFns = [onLocalWrite(() => void refreshPending())];
  syncStatus.set({ phase: "local-only" });
  void refreshPending();
}
