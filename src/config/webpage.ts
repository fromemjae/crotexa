/**
 * Reading web articles (plan §8.A). Imported by the Cloudflare Worker, so this file must stay
 * dependency-free (no imports).
 */
export const WEBPAGE = {
  /** Route on the Cloudflare Worker (EXPO_PUBLIC_RELAY_BACKUP_URL + this). */
  path: "/page",
  maxBytes: 3_000_000,
  maxRedirects: 4,
  timeoutMs: 12_000,
  maxUrlLength: 2048,
  /** Pages one student may fetch per window (counted with the relay's rate limiter). */
  rateLimit: { windowSeconds: 60, perUser: 10, perIp: 20 },
  /** Fewer words than this usually means a paywall, a login page or a page built by scripts. */
  minWords: 60,
} as const;
