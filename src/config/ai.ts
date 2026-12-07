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

/**
 * Bring Your Own free Gemini key (plan §5.4). The model and free-tier budget come from the
 * relay's Gemini entry in src/llm/providers.config.ts, so both paths use the same model.
 */
export const BYOK = {
  providerId: "gemini",
  /** "Test key" round trip. */
  testTimeoutMs: 15_000,
  /** One Gemini call from the phone. */
  requestTimeoutMs: 90_000,
  /** Shown in Settings: where to get a key. */
  guideUrl: "https://aistudio.google.com/app/apikey",
  /** A plausible key: no spaces, 30–200 characters (Google's keys start with "AIza"). */
  keyPattern: /^[A-Za-z0-9_\-]{30,200}$/,
} as const;

/** Vision OCR (plan §6): scanned pages and photos go to Gemini first, Tesseract on any failure. */
export const VISION_OCR = {
  /** Longest image side sent to the model, in pixels; JPEG quality 0–1. */
  maxSide: 1600,
  jpegQuality: 0.8,
  /** More scanned pages than this in one file → the rest use on-device OCR (protects quotas). */
  maxPagesPerFile: 12,
  /** Text the model marks legible but shorter than this counts as a failed read. */
  minChars: 20,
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
