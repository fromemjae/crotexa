import { describe, expect, it } from "vitest";

import { handleRelay } from "@/llm/relay/handler";
import type { Admin } from "@/llm/relay/supabaseAdmin";

const ORIGIN = "https://cortexa.pages.dev";
const LESSON = "11111111-1111-4111-8111-111111111111";
const T0 = Date.parse("2026-12-07T10:00:00Z");

function fakeAdmin(opts: { quotaLeft?: number; usageDown?: boolean } = {}) {
  let left = opts.quotaLeft ?? 5;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const jobs: Record<string, unknown>[] = [];
  const admin: Admin = {
    getUserId: async (t) => (t === "good" ? "user-1" : null),
    rpc: async <T,>(fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      if (fn === "adjust_user_quota") {
        const d = args.p_delta as number;
        if (d > 0 && left <= 0) return false as T;
        left -= d;
        return true as T;
      }
      if (opts.usageDown) throw new Error("db down");
      return undefined as T;
    },
    insert: async (_t, row) => {
      jobs.push(row);
    },
    select: async <T,>() => {
      if (opts.usageDown) throw new Error("db down");
      return [] as T[];
    },
  };
  return { admin, calls, jobs, left: () => left };
}

/** Provider HTTP stub: Groq answers with whatever `reply` returns. */
const providerFetch = (reply: () => Response) => (async (url: string) => (String(url).includes("groq") ? reply() : new Response("no", { status: 500 }))) as unknown as typeof fetch;
const groqJson = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200 });

const env = { ALLOWED_ORIGINS: `${ORIGIN}, http://localhost:8081`, SUPABASE_URL: "https://x.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "svc", GROQ_API_KEY: "g" };
const call1Body = {
  step: "call1",
  lesson_id: LESSON,
  title: "Cells",
  chunks: [{ id: "c1", heading: "Cells", text: "The cell is the basic unit of life." }],
  settings: { language: "en", difficulty: "medium" },
};
const post = (body: unknown, token = "good", origin = ORIGIN) =>
  new Request("https://relay/ai-relay", { method: "POST", headers: { origin, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
const quiet = { log: () => undefined, now: () => T0 };

describe("relay handler", () => {
  it("answers CORS preflight for allowed origins only", async () => {
    const ok = await handleRelay(new Request("https://relay/", { method: "OPTIONS", headers: { origin: "http://localhost:8081" } }), env, quiet);
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-origin")).toBe("http://localhost:8081");
    const bad = await handleRelay(new Request("https://relay/", { method: "OPTIONS", headers: { origin: "https://evil.example" } }), env, quiet);
    expect(bad.status).toBe(403);
  });

  it("requires a valid session", async () => {
    const { admin } = fakeAdmin();
    expect((await handleRelay(post(call1Body, "bad"), env, { ...quiet, admin })).status).toBe(401);
  });

  it("rejects malformed bodies with a readable reason", async () => {
    const { admin } = fakeAdmin();
    const res = await handleRelay(post({ ...call1Body, chunks: [{ id: "x1", heading: null, text: "" }] }), env, { ...quiet, admin });
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/chunks/);
  });

  it("runs call 1 through the chain and logs the job", async () => {
    const { admin, jobs, left } = fakeAdmin();
    const reply = { reviewer_markdown: "## Cells\n- unit of life", key_terms: [], concept_map: [], subtopics: ["Cells"] };
    const res = await handleRelay(post(call1Body), env, { ...quiet, admin, fetch: providerFetch(() => groqJson(reply)) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, step: "call1", provider: "groq", result: { subtopics: ["Cells"] } });
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(jobs[0]).toMatchObject({ user_id: "user-1", lesson_id: LESSON, step: "call1_reviewer", status: "done", provider: "groq", input_tokens: 100 });
    expect(left()).toBe(4);
  });

  it("stops at the student's daily limit", async () => {
    const { admin } = fakeAdmin({ quotaLeft: 0 });
    const res = await handleRelay(post(call1Body), env, { ...quiet, admin, fetch: providerFetch(() => groqJson({})) });
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: "user_quota", run_after: "2026-12-08T00:00:00.000Z" });
  });

  it("defers with run_after and refunds the quota when every provider is busy", async () => {
    const { admin, jobs, left } = fakeAdmin();
    const res = await handleRelay(post(call1Body), env, { ...quiet, admin, fetch: providerFetch(() => new Response("slow down", { status: 429 })) });
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe("all_providers_busy");
    expect(Date.parse(body.run_after)).toBe(T0 + 60_000); // Groq's first cooldown
    expect(left()).toBe(5);
    expect(jobs[0]).toMatchObject({ status: "deferred" });
  });

  it("keeps generating on per-isolate budgets when the usage tables are down", async () => {
    const { admin } = fakeAdmin({ usageDown: true });
    const reply = { reviewer_markdown: "## A\n- b", subtopics: ["A"] };
    const res = await handleRelay(post(call1Body), env, { ...quiet, admin, fetch: providerFetch(() => groqJson(reply)) });
    expect(res.status).toBe(200);
  });

  it("reports which providers are configured on GET", async () => {
    const res = await handleRelay(new Request("https://relay/", { headers: { origin: ORIGIN } }), env, quiet);
    expect(await res.json()).toEqual({ ok: true, providers: ["groq"] });
  });
});
