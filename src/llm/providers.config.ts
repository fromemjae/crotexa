import type { Task } from "./types.ts";

/**
 * The free provider chain (plan §5.1), in fallback order. Model IDs, budgets and flags live
 * here, never in router code; every field can be overridden by relay env vars:
 *   PROVIDER_<ID>_MODEL, PROVIDER_<ID>_ENABLED=true|false, PROVIDER_ORDER=gemini,groq,...
 * Budgets sit ~10% under each free tier so a burst never trips the provider's own limit.
 *
 * Checked 2026-12-07 (re-check each dashboard before changing defaults; plan §16):
 *  - Gemini: gemini-3.5-flash-lite is the current stable Flash-Lite (2.5 Flash is deprecated).
 *  - Groq: openai/gpt-oss-120b on the free plan (~1K requests, ~200K tokens per day).
 *  - Cerebras: no renewing free tier; its trial needs a verified payment method, which breaks
 *    the no-credit-card rule (plan §2.1). Disabled until that changes.
 *  - OpenRouter: ":free" models, 50 requests/day; failed requests count too.
 *  - Cloudflare Workers AI: 10,000 Neurons/day; light tasks only.
 */
export type ProviderKind = "gemini" | "openai";

export type ProviderConfig = {
  id: string;
  kind: ProviderKind;
  model: string;
  /** OpenAI-compatible base URL ({CF_ACCOUNT_ID} is substituted from env). */
  baseUrl?: string;
  /** Env var holding the API key. A provider without its key is skipped. */
  keyEnv: string;
  supportsImages: boolean;
  /** Sends response_format: json_object (OpenAI-compatible providers). */
  jsonMode: boolean;
  enabled: boolean;
  tasks: readonly Task[];
  dailyRequests: number;
  dailyTokens: number;
  /** Informational: requests per minute on the free tier (429s trigger cooldowns). */
  rpm: number;
};

const ALL: readonly Task[] = ["call1", "call2", "regenerate_item", "repair"];
/** Scanned-page OCR needs a vision model; only Gemini's free tier has one (plan §3). */
const ALL_WITH_OCR: readonly Task[] = [...ALL, "ocr"];

export const PROVIDERS: readonly ProviderConfig[] = [
  {
    id: "gemini",
    kind: "gemini",
    model: "gemini-3.5-flash-lite",
    keyEnv: "GEMINI_API_KEY",
    supportsImages: true,
    jsonMode: true,
    enabled: true,
    tasks: ALL_WITH_OCR,
    dailyRequests: 450,
    dailyTokens: 20_000_000,
    rpm: 15,
  },
  {
    id: "groq",
    kind: "openai",
    model: "openai/gpt-oss-120b",
    baseUrl: "https://api.groq.com/openai/v1",
    keyEnv: "GROQ_API_KEY",
    supportsImages: false,
    jsonMode: true,
    enabled: true,
    tasks: ALL,
    dailyRequests: 900,
    dailyTokens: 180_000,
    rpm: 30,
  },
  {
    id: "gemini-flash",
    kind: "gemini",
    model: "gemini-3.8-flash",
    keyEnv: "GEMINI_API_KEY",
    supportsImages: true,
    jsonMode: true,
    enabled: true,
    tasks: ALL_WITH_OCR,
    dailyRequests: 80,
    dailyTokens: 5_000_000,
    rpm: 5,
  },
  {
    id: "gemini-36-flash",
    kind: "gemini",
    model: "gemini-3.6-flash",
    keyEnv: "GEMINI_API_KEY",
    supportsImages: true,
    jsonMode: true,
    enabled: true,
    tasks: ALL_WITH_OCR,
    dailyRequests: 80,
    dailyTokens: 5_000_000,
    rpm: 5,
  },
  {
    id: "cerebras",
    kind: "openai",
    model: "gpt-oss-120b",
    baseUrl: "https://api.cerebras.ai/v1",
    keyEnv: "CEREBRAS_API_KEY",
    supportsImages: false,
    jsonMode: true,
    enabled: false,
    tasks: ALL,
    dailyRequests: 1000,
    dailyTokens: 900_000,
    rpm: 5,
  },
  {
    id: "openrouter",
    kind: "openai",
    model: "meta-llama/llama-3.3-70b-instruct:free",
    baseUrl: "https://openrouter.ai/api/v1",
    keyEnv: "OPENROUTER_API_KEY",
    supportsImages: false,
    jsonMode: true,
    enabled: true,
    tasks: ALL,
    dailyRequests: 45,
    dailyTokens: 2_000_000,
    rpm: 20,
  },
  {
    id: "cloudflare",
    kind: "openai",
    model: "@cf/openai/gpt-oss-120b",
    baseUrl: "https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/ai/v1",
    keyEnv: "CF_AI_TOKEN",
    supportsImages: false,
    jsonMode: true,
    enabled: true,
    tasks: ["regenerate_item", "repair"],
    dailyRequests: 120,
    dailyTokens: 150_000,
    rpm: 60,
  },
];

/** Applies env overrides (order, enabled, model) to the config list. */
export function resolveProviderConfigs(env: Record<string, string | undefined>, base: readonly ProviderConfig[] = PROVIDERS): ProviderConfig[] {
  const order = env.PROVIDER_ORDER?.split(",").map((s) => s.trim()).filter(Boolean);
  const list = order ? order.map((id) => base.find((p) => p.id === id)).filter((p): p is ProviderConfig => Boolean(p)) : [...base];
  return list.map((p) => {
    const key = p.id.toUpperCase();
    const enabled = env[`PROVIDER_${key}_ENABLED`];
    return {
      ...p,
      model: env[`PROVIDER_${key}_MODEL`] || p.model,
      enabled: enabled === undefined ? p.enabled : enabled === "true",
      baseUrl: p.baseUrl?.replace("{CF_ACCOUNT_ID}", env.CF_ACCOUNT_ID ?? ""),
    };
  });
}
