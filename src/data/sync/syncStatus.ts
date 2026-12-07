import { createStore } from "@/lib/store";

/**
 * What the status badge shows (plan §4 "honest system states").
 *  local-only – no account / backend not configured: data stays on this device.
 *  offline    – device offline or backend unreachable/paused: changes are queued.
 *  syncing    – a push/pull is running.
 *  synced     – outbox empty after the last successful sync.
 *  pending    – online, changes queued, next sync soon.
 *  error      – the server rejected a change (kept in the outbox for retry).
 */
export type SyncPhase = "local-only" | "offline" | "syncing" | "synced" | "pending" | "error";

export const syncStatus = createStore({
  phase: "local-only" as SyncPhase,
  pending: 0,
  lastSyncedAt: null as string | null,
  lastError: null as string | null,
});
