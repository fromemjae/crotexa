import { describe, expect, it } from "vitest";

import { PROVIDERS } from "@/llm/providers.config";
import { handleRelay } from "@/llm/relay/handler";
import type { Admin } from "@/llm/relay/supabaseAdmin";

/**
 * Fallback drill, AI part (plan §14 Phase 5): the real provider config with every key set, then
 * one provider switched off at a time. The rest of the matrix is mapped in docs/FALLBACK_DRILL.md.
 */
const HOSTS: Record<string, string> = {
  gemini: "models/gemini-3.5-flash-lite",
  "gemini-flash": "models/gemini-3.8-flash",
  "gemini-36-flash": "models/gemini-3.6-flash",
  groq: "api.groq.com",
  openrouter: "openrouter.ai",
  cloudflare: "api.cloudflare.com",
};
const env = {
  ALLOWED_ORIGINS: "https://app.test", SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "s",
  GEMINI_API_KEY: "k", GROQ_API_KEY: "k", OPENROUTER_API_KEY: "k", CF_ACCOUNT_ID: "a", CF_AI_TOKEN: "k",
};
const live = PROVIDERS.filter((p) => p.enabled).map((p) => p.id);
/** Cloudflare's small free allowance is kept for single-item fixes, so it never writes a whole reviewer. */
const writers = PROVIDERS.filter((p) => p.enabled && p.tasks.includes("call1")).map((p) => p.id);
const reviewer = JSON.stringify({ reviewer_markdown: "## Cells", key_terms: [], subtopics: ["Cells"] });

async function drill(down: string[], how: () => Response | Promise<Response>, dbDown = false) {
  const idOf = (url: string) => Object.entries(HOSTS).find(([, h]) => url.includes(h))?.[0] ?? "?";
  const fetchFn = (async (url: string) => {
    const id = idOf(String(url));
    if (down.includes(id)) return how();
    const body =
      id.startsWith("gemini")
        ? { candidates: [{ content: { parts: [{ text: reviewer }] } }], usageMetadata: {} }
        : { choices: [{ message: { content: reviewer } }], usage: {}, result: { response: reviewer } };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const fail = async () => {
    throw new Error("database paused");
  };
  const admin = {
    getUserId: async () => "u",
    rpc: dbDown ? fail : async () => true,
    insert: dbDown ? fail : async () => undefined,
    select: dbDown ? fail : async () => [],
  } as unknown as Admin;
  const req = new Request("https://relay.test", {
    method: "POST",
    headers: { origin: "https://app.test", authorization: "Bearer t" },
    body: JSON.stringify({ step: "call1", lesson_id: "11111111-1111-4111-8111-111111111111", title: "Cells", chunks: [{ id: "c1", heading: null, text: "The cell is the basic unit of life." }], settings: { language: "en", difficulty: "medium" } }),
  });
  const res = await handleRelay(req, env, { admin, fetch: fetchFn, log: () => undefined, now: () => Date.parse("2027-01-01T00:00:00Z") + drillNo++ * 86_400_000 });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}
let drillNo = 0; // a new day per drill: cooldowns from one don't leak into the next

describe("fallback drill: AI providers", () => {
  it("covers every provider that is switched on", () => expect(Object.keys(HOSTS).sort()).toEqual([...live].sort()));

  for (const [label, how] of [
    ["rate-limited (429)", () => new Response("slow down", { status: 429 })],
    ["down (503)", () => new Response("oops", { status: 503 })],
    ["unreachable", () => Promise.reject(new TypeError("fetch failed"))],
    ["answering with broken JSON", () => new Response("<html>", { status: 200 })],
    ["removed its model (404)", () => new Response("model not found", { status: 404 })],
  ] as const) {
    it.each(live)(`%s ${label}: the next one answers`, async (id) => {
      const r = await drill([id], how);
      expect(r.status).toBe(200);
      expect(r.body.provider).toBe(writers.find((x) => x !== id));
    });
  }

  it.each(writers)("only %s left: it still works", async (id) => {
    const r = await drill(live.filter((x) => x !== id), () => new Response("", { status: 429 }));
    expect(r).toMatchObject({ status: 200, body: { provider: id } });
  });

  it("all of them down: an honest 'busy' with a time to retry, never a crash", async () => {
    const r = await drill([...live], () => new Response("", { status: 429 }));
    expect(r).toMatchObject({ status: 429, body: { error: "all_providers_busy", run_after: expect.any(String) } });
  });

  it("usage tables unreachable: AI keeps working from memory budgets", async () => {
    expect((await drill([], () => new Response(), true)).status).toBe(200);
  });
});
