import { describe, expect, it } from "vitest";

import { geminiProvider, openAiCompatibleProvider, buildProviders } from "@/llm/adapters";
import { normalizeForMatch, quoteIsInChunk } from "@/llm/citations";
import { extractJson } from "@/llm/json";
import { questionCounts, runCall1, runCall2, runRegenerate } from "@/llm/pipeline";
import { PROVIDERS, resolveProviderConfigs } from "@/llm/providers.config";
import { generate } from "@/llm/router";
import { MemoryUsageStore, nextUtcMidnight } from "@/llm/usage";
import { ProviderError, type LlmRequest, type Provider, type Task } from "@/llm/types";

const T0 = Date.parse("2026-12-07T10:00:00Z");
const req: LlmRequest = { system: "s", prompt: "p", maxOutputTokens: 100, temperature: 0 };
const okParse = (j: unknown) => (j && typeof j === "object" && "a" in j ? { ok: true as const, data: j as { a: number } } : { ok: false as const, error: "missing a" });

function fake(id: string, replies: (string | ProviderError)[], opts: Partial<Provider> = {}) {
  const calls: LlmRequest[] = [];
  const p: Provider & { calls: LlmRequest[] } = {
    id,
    model: `${id}-model`,
    supportsImages: false,
    tasks: ["call1", "call2", "regenerate_item", "repair"] as Task[],
    budget: { dailyRequests: 100, dailyTokens: 1_000_000 },
    calls,
    async call(r) {
      calls.push(r);
      const next = replies.shift();
      if (next === undefined) throw new Error("no more replies");
      if (next instanceof ProviderError) throw next;
      return { text: next, inputTokens: 10, outputTokens: 5 };
    },
    ...opts,
  };
  return p;
}

describe("router", () => {
  it("returns the first provider's valid answer", async () => {
    const a = fake("a", ['{"a":1}']);
    const b = fake("b", ['{"a":2}']);
    const r = await generate("call1", req, okParse, "{a}", [a, b], { usage: new MemoryUsageStore(), now: () => T0 });
    expect(r).toMatchObject({ ok: true, data: { a: 1 }, provider: "a" });
    expect(b.calls).toHaveLength(0);
  });

  it("falls back in order on 429, and cools the failed provider down with doubling", async () => {
    const usage = new MemoryUsageStore();
    let now = T0;
    const a = fake("a", [new ProviderError(429, "rate"), new ProviderError(503, "down")]);
    const b = fake("b", ['{"a":2}', '{"a":3}', '{"a":4}']);
    const opts = { usage, now: () => now, cooldownMs: 60_000, maxCooldownMs: 3_600_000 };
    expect(await generate("call1", req, okParse, "", [a, b], opts)).toMatchObject({ ok: true, provider: "b" });
    expect((await usage.get("a", "2026-12-07")).cooldownUntil).toBe(T0 + 60_000);
    // still cooling: a is skipped without a call
    now = T0 + 30_000;
    await generate("call1", req, okParse, "", [a, b], opts);
    expect(a.calls).toHaveLength(1);
    // after cooldown: fails again → level 2 → 120 s
    now = T0 + 61_000;
    await generate("call1", req, okParse, "", [a, b], opts);
    expect(a.calls).toHaveLength(2);
    expect(await usage.get("a", "2026-12-07")).toMatchObject({ cooldownUntil: now + 120_000, cooldownLevel: 2 });
  });

  it("caps cooldowns at one hour", async () => {
    const usage = new MemoryUsageStore();
    await usage.setCooldown("a", null, 10);
    await generate("call1", req, okParse, "", [fake("a", [new ProviderError(429, "x")])], { usage, now: () => T0 });
    expect((await usage.get("a", "2026-12-07")).cooldownUntil).toBe(T0 + 3_600_000);
  });

  it("repairs invalid JSON once on the same provider before moving on", async () => {
    const a = fake("a", ["```json\n{\"b\": 1}\n```", '{"a": 7}']);
    const r = await generate("call1", req, okParse, "{a:number}", [a], { usage: new MemoryUsageStore(), now: () => T0 });
    expect(r).toMatchObject({ ok: true, data: { a: 7 } });
    expect(a.calls[1]!.prompt).toContain("missing a");
    expect(r.attempts.map((x) => x.outcome)).toEqual(["invalid_json", "repaired", "ok"]);
  });

  it("moves to the next provider when the repair also fails", async () => {
    const a = fake("a", ["nope", "still nope"]);
    const b = fake("b", ['{"a":1}']);
    const r = await generate("call1", req, okParse, "", [a, b], { usage: new MemoryUsageStore(), now: () => T0 });
    expect(r).toMatchObject({ ok: true, provider: "b" });
    expect(a.calls).toHaveLength(2);
  });

  it("skips providers over their daily budget and reports exhaustion until UTC midnight", async () => {
    const usage = new MemoryUsageStore();
    await usage.record("a", "2026-12-07", { requests: 100, inputTokens: 0, outputTokens: 0 });
    const r = await generate("call1", req, okParse, "", [fake("a", ['{"a":1}'])], { usage, now: () => T0 });
    expect(r).toMatchObject({ ok: false, reason: "exhausted", retryAt: Date.parse("2026-12-08T00:00:00Z") });
    expect(nextUtcMidnight(T0)).toBe(Date.parse("2026-12-08T00:00:00Z"));
  });

  it("reports the earliest cooldown end when providers are only cooling down", async () => {
    const usage = new MemoryUsageStore();
    await usage.setCooldown("a", T0 + 90_000, 1);
    const r = await generate("call1", req, okParse, "", [fake("a", [])], { usage, now: () => T0 });
    expect(r).toMatchObject({ ok: false, reason: "exhausted", retryAt: T0 + 90_000 });
  });

  it("routes images only to image-capable providers and respects task lists", async () => {
    const text = fake("text", ['{"a":1}']);
    const light = fake("light", ['{"a":1}'], { tasks: ["repair"] });
    const vision = fake("vision", ['{"a":2}'], { supportsImages: true });
    const r = await generate("call1", { ...req, images: [{ mimeType: "image/png", data: "x" }] }, okParse, "", [light, text, vision], { usage: new MemoryUsageStore(), now: () => T0 });
    expect(r).toMatchObject({ ok: true, provider: "vision" });
    expect(r.attempts.slice(0, 2).map((a) => a.outcome)).toEqual(["skipped_task", "skipped_images"]);
  });

  it("counts failed requests against the budget and times out slow providers", async () => {
    const usage = new MemoryUsageStore();
    const slow: Provider = { ...fake("slow", []), call: (_r, signal) => new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted")))) };
    const r = await generate("call1", req, okParse, "", [slow], { usage, now: () => T0, timeoutMs: 20 });
    expect(r.ok).toBe(false);
    expect(r.attempts[0]!.error).toMatch(/^504/);
    expect((await usage.get("slow", "2026-12-07")).requests).toBe(1);
  });
});

describe("JSON extraction", () => {
  it("handles fences, prose, nested braces in strings and trailing commas", () => {
    expect(extractJson('Sure! ```json\n{"a": "x}y", "b": [1,2,],}\n``` hope it helps')).toEqual({ a: "x}y", b: [1, 2] });
    expect(extractJson("no json here")).toBeUndefined();
  });
});

describe("citation check", () => {
  const chunk = "The mitochondrion is the site of cellular respiration, where glucose is broken down.";
  it("accepts exact quotes despite case, curly quotes and punctuation", () => {
    expect(quoteIsInChunk("the Mitochondrion is the site of cellular respiration", chunk)).toBe(true);
    expect(quoteIsInChunk("“site of cellular respiration —", chunk)).toBe(true);
  });
  it("rejects invented, too-short or missing quotes", () => {
    expect(quoteIsInChunk("the mitochondrion makes proteins", chunk)).toBe(false);
    expect(quoteIsInChunk("glucose", chunk)).toBe(false);
    expect(quoteIsInChunk(null, chunk)).toBe(false);
  });
  it("normalises dashes and whitespace", () => expect(normalizeForMatch("A—b   C")).toBe("a b c"));
});

const chunks = [
  { id: "c1", heading: "Cells", text: "The cell is the basic unit of life. The nucleus stores the cell's DNA and controls its activities." },
  { id: "c2", heading: "Energy", text: "The mitochondrion is the site of cellular respiration, where glucose is broken down to release ATP." },
];
const settings = { language: "en" as const, difficulty: "medium" as const };
const card = (front: string, quote: string, chunk_id = "c1") => ({ front, back: "Answer.", chunk_id, source_quote: quote });
const q = (prompt: string, quote: string, extra: Record<string, unknown> = {}) => ({
  type: "mcq", prompt, options: ["Nucleus", "Ribosome", "Mitochondrion", "Vacuole"], answer: "mitochondrion",
  explanation: "Because.", subtopic: "energy", chunk_id: "c2", source_quote: quote, ...extra,
});

describe("pipeline", () => {
  it("call 1 validates the reviewer shape", async () => {
    const reply = JSON.stringify({ reviewer_markdown: "## Cells\n- **Cell**: unit of life", key_terms: [{ term: "Cell", definition: "Unit of life." }], concept_map: [], subtopics: ["Cells", "Energy"] });
    const r = await runCall1("Bio", chunks, settings, { providers: [fake("a", [reply])], router: { usage: new MemoryUsageStore(), now: () => T0 } });
    expect(r).toMatchObject({ ok: true, data: { subtopics: ["Cells", "Energy"] } });
  });

  it("call 2 keeps cited items, drops invented ones, normalises answers and subtopics", async () => {
    const reply = JSON.stringify({
      flashcards: [card("What is the cell?", "The cell is the basic unit of life"), card("Made up", "cells are tiny planets that orbit"), { front: "bad" }],
      questions: [
        q("Site of respiration?", "site of cellular respiration, where glucose"),
        q("TF", "glucose is broken down to release ATP", { type: "tf", options: [], answer: "true" }),
        q("Invented", "ATP is made by ribosomes in the cell wall"),
      ],
    });
    const r = await runCall2("Bio", chunks, ["Cells", "Energy"], { flashcards: 2, mcq: 2, tf: 1, identification: 0 }, settings, {
      providers: [fake("a", [reply, JSON.stringify({ flashcards: [], questions: [] })])],
      router: { usage: new MemoryUsageStore(), now: () => T0 },
    });
    if (!r.ok) throw new Error("expected ok");
    expect(r.flashcards.map((f) => f.front)).toEqual(["What is the cell?"]);
    expect(r.questions[0]).toMatchObject({ answer: "Mitochondrion", subtopic: "Energy" });
    expect(r.questions[1]).toMatchObject({ type: "tf", options: ["True", "False"], answer: "True" });
    expect(r.dropped).toMatchObject({ invalid: 1, uncited: 2 });
  });

  it("call 2 tops up once when the citation check removes too much", async () => {
    const bad = JSON.stringify({ flashcards: [card("A", "invented words that are not there"), card("B", "also invented and not in chunk")], questions: [] });
    const good = JSON.stringify({ flashcards: [card("C", "The nucleus stores the cell's DNA"), card("D", "where glucose is broken down to release ATP", "c2")], questions: [] });
    const p = fake("a", [bad, good]);
    const r = await runCall2("Bio", chunks, ["Cells"], { flashcards: 2, mcq: 0, tf: 0, identification: 0 }, settings, { providers: [p], router: { usage: new MemoryUsageStore(), now: () => T0 } });
    if (!r.ok) throw new Error("expected ok");
    expect(r.flashcards.map((f) => f.front)).toEqual(["C", "D"]);
    expect(p.calls[1]!.prompt).toContain("Write exactly 2 flashcards");
    expect(p.calls).toHaveLength(2);
  });

  it("regenerate rejects an uncited replacement, then accepts a cited one", async () => {
    const r = await runRegenerate("flashcard", chunks[0]!, "Q / A", "Wrong answer", null, settings, {
      providers: [fake("a", [JSON.stringify({ flashcard: card("X", "not from the chunk at all here") }), JSON.stringify({ flashcard: card("What does the nucleus do?", "nucleus stores the cell's DNA") })])],
      router: { usage: new MemoryUsageStore(), now: () => T0 },
    });
    expect(r).toMatchObject({ ok: true, item: { front: "What does the nucleus do?", chunk_id: "c1" } });
  });

  it("splits question totals by the mix", () => {
    expect(questionCounts(10, { mcq: 60, tf: 20, identification: 20 })).toEqual({ mcq: 6, tf: 2, identification: 2 });
    expect(questionCounts(7, { mcq: 100, tf: 0, identification: 0 })).toEqual({ mcq: 7, tf: 0, identification: 0 });
  });
});

describe("provider config and adapters", () => {
  it("ships Cerebras disabled (no card-free tier) and supports env overrides", () => {
    expect(PROVIDERS.find((p) => p.id === "cerebras")!.enabled).toBe(false);
    const cfg = resolveProviderConfigs({ PROVIDER_ORDER: "groq,gemini", PROVIDER_GROQ_MODEL: "x", PROVIDER_GEMINI_ENABLED: "false", CF_ACCOUNT_ID: "acc" });
    expect(cfg.map((c) => [c.id, c.model, c.enabled])).toEqual([["groq", "x", true], ["gemini", "gemini-3.5-flash-lite", false]]);
    expect(resolveProviderConfigs({ CF_ACCOUNT_ID: "acc" }).find((c) => c.id === "cloudflare")!.baseUrl).toContain("/accounts/acc/ai/v1");
  });

  it("only builds providers that are enabled and have a key", () => {
    const list = buildProviders(resolveProviderConfigs({}), { GROQ_API_KEY: "k", CEREBRAS_API_KEY: "k" });
    expect(list.map((p) => p.id)).toEqual(["groq"]);
  });

  it("speaks the Gemini and OpenAI-compatible wire formats", async () => {
    const seen: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
      const gem = url.includes("googleapis");
      return new Response(
        JSON.stringify(gem ? { candidates: [{ content: { parts: [{ text: "{}" }] } }], usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 4 } } : { choices: [{ message: { content: "{}" } }], usage: { prompt_tokens: 5, completion_tokens: 6 } }),
        { status: 200 },
      );
    }) as typeof fetch;
    const [g, o] = [PROVIDERS[0]!, PROVIDERS[1]!];
    const signal = new AbortController().signal;
    expect(await geminiProvider(g, "gk", fetchFn).call(req, signal)).toEqual({ text: "{}", inputTokens: 3, outputTokens: 4 });
    expect(await openAiCompatibleProvider(o, "ok", fetchFn).call(req, signal)).toEqual({ text: "{}", inputTokens: 5, outputTokens: 6 });
    expect(seen[0]!.headers["x-goog-api-key"]).toBe("gk");
    expect(seen[0]!.body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
    expect(seen[1]!.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(seen[1]!.body.response_format).toEqual({ type: "json_object" });
  });

  it("maps HTTP failures to ProviderError with status", async () => {
    const fetchFn = (async () => new Response("slow down", { status: 429 })) as unknown as typeof fetch;
    await expect(openAiCompatibleProvider(PROVIDERS[1]!, "k", fetchFn).call(req, new AbortController().signal)).rejects.toMatchObject({ status: 429, isRateLimit: true });
  });
});
