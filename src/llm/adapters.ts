import type { ProviderConfig } from "./providers.config.ts";
import { ProviderError, type LlmRequest, type LlmResponse, type Provider } from "./types.ts";

type Fetch = typeof fetch;

async function postJson(fetchFn: Fetch, url: string, headers: Record<string, string>, body: unknown, signal: AbortSignal) {
  let res: Response;
  try {
    res = await fetchFn(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal });
  } catch (e) {
    throw new ProviderError(0, e instanceof Error ? e.message : "network error");
  }
  const text = await res.text();
  if (!res.ok) throw new ProviderError(res.status, text.slice(0, 300));
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError(502, "provider returned non-JSON envelope");
  }
}

/** Google Gemini generateContent (JSON output mode; images as inline data). */
export function geminiProvider(cfg: ProviderConfig, apiKey: string, fetchFn: Fetch = fetch): Provider {
  return {
    id: cfg.id,
    model: cfg.model,
    supportsImages: cfg.supportsImages,
    tasks: cfg.tasks,
    budget: { dailyRequests: cfg.dailyRequests, dailyTokens: cfg.dailyTokens },
    async call(req: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
      const parts: Record<string, unknown>[] = [{ text: req.prompt }];
      for (const img of req.images ?? []) parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
      const json = await postJson(
        fetchFn,
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`,
        { "x-goog-api-key": apiKey },
        {
          systemInstruction: { parts: [{ text: req.system }] },
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: req.temperature,
            maxOutputTokens: req.maxOutputTokens,
            ...(cfg.jsonMode ? { responseMimeType: "application/json" } : {}),
          },
        },
        signal,
      );
      const cand = (json.candidates as { content?: { parts?: { text?: string }[] }; finishReason?: string }[] | undefined)?.[0];
      const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      if (!text) throw new ProviderError(502, `empty response (${cand?.finishReason ?? "no candidate"})`);
      const usage = json.usageMetadata as { promptTokenCount?: number; candidatesTokenCount?: number } | undefined;
      return { text, inputTokens: usage?.promptTokenCount ?? 0, outputTokens: usage?.candidatesTokenCount ?? 0 };
    },
  };
}

/** Any OpenAI-compatible chat/completions API: Groq, Cerebras, OpenRouter, Workers AI. */
export function openAiCompatibleProvider(cfg: ProviderConfig, apiKey: string, fetchFn: Fetch = fetch): Provider {
  return {
    id: cfg.id,
    model: cfg.model,
    supportsImages: false,
    tasks: cfg.tasks,
    budget: { dailyRequests: cfg.dailyRequests, dailyTokens: cfg.dailyTokens },
    async call(req: LlmRequest, signal: AbortSignal): Promise<LlmResponse> {
      const json = await postJson(
        fetchFn,
        `${cfg.baseUrl}/chat/completions`,
        { authorization: `Bearer ${apiKey}`, ...(cfg.id === "openrouter" ? { "x-title": "Cortexa" } : {}) },
        {
          model: cfg.model,
          messages: [
            { role: "system", content: req.system },
            { role: "user", content: req.prompt },
          ],
          temperature: req.temperature,
          max_tokens: req.maxOutputTokens,
          ...(cfg.jsonMode ? { response_format: { type: "json_object" } } : {}),
        },
        signal,
      );
      const choice = (json.choices as { message?: { content?: string } }[] | undefined)?.[0];
      const text = choice?.message?.content ?? "";
      if (!text) throw new ProviderError(502, "empty response");
      const usage = json.usage as { prompt_tokens?: number; completion_tokens?: number } | undefined;
      return { text, inputTokens: usage?.prompt_tokens ?? 0, outputTokens: usage?.completion_tokens ?? 0 };
    },
  };
}

/** Builds the live chain: enabled providers whose API key is present, in config order. */
export function buildProviders(configs: ProviderConfig[], env: Record<string, string | undefined>, fetchFn: Fetch = fetch): Provider[] {
  return configs
    .filter((c) => c.enabled && env[c.keyEnv] && (c.kind === "gemini" || c.baseUrl))
    .map((c) => (c.kind === "gemini" ? geminiProvider(c, env[c.keyEnv]!, fetchFn) : openAiCompatibleProvider(c, env[c.keyEnv]!, fetchFn)));
}
