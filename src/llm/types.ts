/**
 * Platform-neutral AI types. Everything under src/llm runs in the app, in a Supabase Edge
 * Function (Deno) and in a Cloudflare Worker: relative imports with explicit ".ts" only, no
 * React Native, no path aliases, no Node APIs. Only dependency: zod.
 */

export type Task = "call1" | "call2" | "regenerate_item" | "repair" | "ocr";

export type LlmRequest = {
  system: string;
  prompt: string;
  maxOutputTokens: number;
  temperature: number;
  /** Base64 images (scanned pages). Only providers with supportsImages receive these. */
  images?: { mimeType: string; data: string }[];
};

export type LlmResponse = { text: string; inputTokens: number; outputTokens: number };

export type Provider = {
  id: string;
  model: string;
  supportsImages: boolean;
  tasks: readonly Task[];
  budget: { dailyRequests: number; dailyTokens: number };
  call: (req: LlmRequest, signal: AbortSignal) => Promise<LlmResponse>;
};

/** HTTP-level provider failure; 429 and 5xx start a cooldown (plan §5.2). */
export class ProviderError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
  get isRateLimit() {
    return this.status === 429;
  }
  get isServerError() {
    return this.status >= 500 || this.status === 0;
  }
}

export type AttemptLog = {
  provider: string;
  model: string;
  outcome: "ok" | "skipped_budget" | "skipped_cooldown" | "skipped_task" | "skipped_images" | "invalid_json" | "repaired" | "error";
  latencyMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
};
