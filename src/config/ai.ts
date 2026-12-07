import { env } from "./env";

/**
 * Client-side AI settings. Provider model IDs, budgets and keys live with the relay
 * (src/llm/providers.config.ts + relay secrets), never in the app.
 */
export const AI_CLIENT = {
  /** Relay URLs in failover order (plan §9: Supabase Edge Function, then Cloudflare Worker). */
  relayUrls: [env.relayPrimaryUrl, env.relayBackupUrl].filter((u): u is string => Boolean(u)),
  /** Per-request timeout for one relay call (the relay itself may try several providers). */
  requestTimeoutMs: 150_000,
  /** A relay "busy" answer further away than this is shown as "ready tomorrow morning". */
  tomorrowThresholdMs: 30 * 60_000,
  /** Attempts before a lesson that keeps failing validation is marked Failed. */
  maxJobAttempts: 3,
  /** Retry delay after a network error or invalid AI output. */
  retryDelayMs: 2 * 60_000,
} as const;

export type Difficulty = "easy" | "medium" | "hard";
export type GenerationLanguage = "en" | "fil" | "match";

export type GenerationSettings = {
  language: GenerationLanguage;
  difficulty: Difficulty;
  flashcards: number;
  questions: number;
  /** Question type mix in percent (mcq + tf + identification = 100). */
  mix: { mcq: number; tf: number; identification: number };
};

/** Defaults for plan §8.B generation settings. */
export const DEFAULT_GENERATION: GenerationSettings = {
  language: "match",
  difficulty: "medium",
  flashcards: 15,
  questions: 10,
  mix: { mcq: 60, tf: 20, identification: 20 },
};

export const GENERATION_LIMITS = { flashcardsMax: 40, questionsMax: 30 } as const;
