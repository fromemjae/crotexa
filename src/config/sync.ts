/** Sync engine tuning. Change here, never in engine code. */
export const SYNC_CONFIG = {
  /** Background sync interval while the app is open and online. */
  intervalMs: 60_000,
  /** Debounce after a local write before pushing. */
  pushDebounceMs: 1_500,
  /** Rows per upsert request. */
  pushBatchSize: 200,
  /** Rows per pull page. */
  pullPageSize: 500,
  /**
   * Re-read this much history on every pull: covers transactions that committed after a later
   * row was already seen. Merges are idempotent, so overlap is safe.
   */
  pullOverlapMs: 30_000,
  /** Give up retrying an outbox entry automatically after this many failures (still kept). */
  maxAttempts: 8,
} as const;
