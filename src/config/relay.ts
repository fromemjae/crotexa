/**
 * Relay limits (plan §6, §13). Imported by the shared relay handler, so this file must stay
 * dependency-free (no imports): it is bundled into the Supabase Edge Function and the Worker.
 */
export const RELAY = {
  /** Per-user daily limits on the shared free quota. BYOK users bypass the relay entirely. */
  userDaily: {
    /** One upload = one AI Call 1 (Call 2 for the same lesson counts as an AI call). */
    uploads: 3,
    /** Call 2 runs, single-item regenerations and "explain more". */
    aiCalls: 30,
  },
  /** Request caps: 15,000 words ≈ 110,000 chars of source text, plus JSON overhead; an OCR
   *  request carries one page image (≈ 1.1 MB base64 at most, see AI_CLIENT.ocrImage). */
  maxBodyBytes: 1_600_000,
  maxImageBase64Chars: 1_500_000,
  maxChunks: 120,
  maxChunkChars: 20_000,
  maxTotalChars: 140_000,
  /** One provider attempt; the router may try several within one relay request. */
  providerTimeoutMs: 60_000,
  cooldownBaseMs: 60_000,
  cooldownMaxMs: 3_600_000,
  /** Burst limits (plan §13 "rate limit the relay per user and per IP"): requests per window. */
  rateLimit: { windowSeconds: 60, perUser: 12, perIp: 30 },
} as const;
