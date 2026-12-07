import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@/data/local/db";
import { wipeLocalData } from "@/data/repos/account";
import { deferredRate, formatAmount, usageMeters, type AdminOverview } from "@/features/admin/usage";
import { getByokKey, looksLikeKey, maskKey, removeByokKey, saveByokKey, testByokKey } from "@/features/byok/byokKey";
import { runWithKey } from "@/features/generation/aiClient";
import { RelayCallError } from "@/features/generation/relayClient";
import { cleanProps, createTelemetry, scrub, sentryEndpoint, type ErrorReport, type EventReport } from "@/lib/telemetry";
import { PROVIDERS } from "@/llm/providers.config";

import { buildCsp } from "../../scripts/csp.ts";

const KEY = "AIzaSyD-test-key-000000000000000000000";
const LESSON = "11111111-1111-4111-8111-111111111111";
const call1 = {
  step: "call1" as const,
  lesson_id: LESSON,
  title: "Cells",
  chunks: [{ id: "c1", heading: "Cells", text: "The cell is the basic unit of life." }],
  settings: { language: "en" as const, difficulty: "medium" as const },
};
const gemini = (obj: unknown, status = 200) =>
  new Response(status === 200 ? JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }) : JSON.stringify({ error: { message: "API key not valid. Please pass a valid API key." } }), { status });

describe("BYOK: the student's own Gemini key (plan §5.4)", () => {
  beforeEach(async () => {
    await removeByokKey();
  });

  it("stores the key only in the local meta table (never the sync outbox) and removes it on sign-out", async () => {
    await saveByokKey(`  ${KEY}  `);
    expect(await getByokKey()).toBe(KEY);
    expect((await db.outbox.toArray()).some((e) => JSON.stringify(e).includes(KEY))).toBe(false);
    await wipeLocalData();
    expect(await getByokKey()).toBeNull();
  });

  it("validates, masks and tests keys without spending tokens", async () => {
    expect(looksLikeKey(KEY)).toBe(true);
    expect(looksLikeKey("has spaces in it")).toBe(false);
    expect(maskKey(KEY)).toBe("AIza…0000");
    const urls: string[] = [];
    const answer = (status: number) =>
      (async (url: string, init: RequestInit) => {
        urls.push(url);
        expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(KEY); // header, not the URL
        return new Response("{}", { status });
      }) as unknown as typeof fetch;
    expect(await testByokKey(KEY, answer(200))).toBe("ok");
    expect(await testByokKey(KEY, answer(400))).toBe("invalid");
    expect(await testByokKey(KEY, answer(429))).toBe("quota");
    expect(urls.every((u) => u.startsWith("https://generativelanguage.googleapis.com/") && !u.includes(KEY))).toBe(true);
  });

  it("runs a pipeline step on the phone, talking only to Google", async () => {
    const urls: string[] = [];
    const fetchFn = (async (url: string) => {
      urls.push(String(url));
      return gemini({ reviewer_markdown: "## Cells", key_terms: [], subtopics: ["Cells"] });
    }) as unknown as typeof fetch;
    const r = await runWithKey<{ subtopics: string[] }>(call1, KEY, fetchFn);
    expect(r).toMatchObject({ source: "byok", provider: "byok:gemini", result: { subtopics: ["Cells"] } });
    expect(urls.every((u) => u.startsWith("https://generativelanguage.googleapis.com/"))).toBe(true);
    expect(urls[0]).toContain(PROVIDERS.find((p) => p.id === "gemini")!.model);
  });

  it("reports a refused key and a used-up free quota distinctly", async () => {
    const refused = (async () => gemini(null, 400)) as unknown as typeof fetch;
    await expect(runWithKey(call1, KEY, refused)).rejects.toMatchObject({ code: "byok_invalid" });
    const busy = (async () => new Response("quota", { status: 429 })) as unknown as typeof fetch;
    const err = await runWithKey(call1, KEY, busy).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(RelayCallError);
    expect(err).toMatchObject({ code: "all_providers_busy" });
  });

  it("applies the relay's request caps on the phone too", async () => {
    await expect(runWithKey({ ...call1, chunks: [] }, KEY, fetch)).rejects.toMatchObject({ code: "bad_request" });
  });
});

describe("telemetry (Sentry/PostHog → Supabase fallback)", () => {
  const ids = async () => ({ userId: "u1", deviceId: "d1" });
  const sinks = () => {
    const out = { primaryErrors: [] as ErrorReport[], fallbackErrors: [] as ErrorReport[], fallbackEvents: [] as EventReport[], primaryUp: true, fallbackUp: true };
    return {
      out,
      sinks: {
        primaryError: async (e: ErrorReport) => {
          if (!out.primaryUp) return false; // e.g. Sentry 429: free quota used up
          out.primaryErrors.push(e);
          return true;
        },
        fallbackError: async (e: ErrorReport) => (out.fallbackUp ? (out.fallbackErrors.push(e), true) : false),
        fallbackEvent: async (e: EventReport) => (out.fallbackUp ? (out.fallbackEvents.push(e), true) : false),
      },
    };
  };

  it("scrubs keys, tokens, emails and URL secrets from messages", () => {
    const s = scrub(`fail ${KEY} for juan@school.edu.ph Bearer abc.def.ghi https://x.co/?key=123&a=1 eyJhbGciOiJIUzI1NiJ9.payload`);
    expect(s).not.toContain(KEY);
    expect(s).not.toContain("juan@");
    expect(s).toContain("Bearer [token]");
    expect(s).toContain("key=[redacted]");
    expect(s).not.toContain("eyJhbGci");
  });

  it("keeps only short scalar props with safe names", () => {
    expect(cleanProps({ ok: 1, mode: "ai", "Bad Key": 1, nested: { a: 1 }, long: "x".repeat(200), inf: Infinity })).toEqual({ ok: 1, mode: "ai", long: "x".repeat(80), inf: null });
  });

  it("falls back to Supabase when Sentry refuses, queues when both are down, flushes later", async () => {
    const { out, sinks: s } = sinks();
    const t = createTelemetry(s, ids);
    await t.captureError(new Error("first"));
    expect(out.primaryErrors).toHaveLength(1);
    out.primaryUp = false;
    await t.captureError(new Error("second"));
    expect(out.fallbackErrors.map((e) => e.message)).toEqual(["Error: second"]);
    out.fallbackUp = false;
    await t.track("quiz_finished", { score_pct: 80 });
    expect(t.pending()).toBe(1);
    out.fallbackUp = true;
    await t.flush();
    expect(out.fallbackEvents).toEqual([{ name: "quiz_finished", props: { score_pct: 80 } }]);
  });

  it("dedupes repeated errors, caps per session, and stops when turned off", async () => {
    const { out, sinks: s } = sinks();
    const t = createTelemetry(s, ids, { maxErrors: 2, maxEvents: 1, maxQueued: 5 });
    await t.captureError(new Error("same"));
    await t.captureError(new Error("same"));
    await t.captureError(new Error("other"));
    await t.captureError(new Error("third"));
    expect(out.primaryErrors.map((e) => e.message)).toEqual(["Error: same", "Error: other"]);
    t.setEnabled(false);
    await t.track("anything");
    expect(out.fallbackEvents).toHaveLength(0);
  });

  it("parses a Sentry DSN into its envelope endpoint", () => {
    expect(sentryEndpoint("https://abc123@o42.ingest.us.sentry.io/77")).toEqual({ url: "https://o42.ingest.us.sentry.io/api/77/envelope/?sentry_key=abc123&sentry_version=7", publicKey: "abc123" });
    expect(sentryEndpoint("not a dsn")).toBeNull();
  });
});

describe("Content-Security-Policy (plan §13)", () => {
  const env = {
    EXPO_PUBLIC_SUPABASE_URL: "https://abc.supabase.co",
    EXPO_PUBLIC_RELAY_PRIMARY_URL: "https://abc.supabase.co/functions/v1/ai-relay",
    EXPO_PUBLIC_RELAY_BACKUP_URL: "https://ai-relay.me.workers.dev/",
    EXPO_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.sentry.io/2",
  };
  const directive = (csp: string, name: string) => csp.split("; ").find((d) => d.startsWith(`${name} `)) ?? "";

  it("allows exactly the hosts this build talks to, with no JS eval", () => {
    const csp = buildCsp(env, ["sha256-abc"]);
    const connect = directive(csp, "connect-src");
    for (const host of ["'self'", "https://abc.supabase.co", "wss://abc.supabase.co", "https://ai-relay.me.workers.dev", "https://generativelanguage.googleapis.com", "https://o1.ingest.sentry.io"]) expect(connect).toContain(host);
    expect(directive(csp, "script-src")).toBe("script-src 'self' 'sha256-abc' 'wasm-unsafe-eval'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(directive(csp, "object-src")).toBe("object-src 'none'");
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(directive(csp, "frame-src")).toBe("frame-src 'none'");
  });

  it("adds Turnstile only when configured, and drops frame-ancestors from the <meta> copy", () => {
    const csp = buildCsp({ ...env, EXPO_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAA" }, [], { forMeta: true });
    expect(directive(csp, "frame-src")).toBe("frame-src https://challenges.cloudflare.com");
    expect(directive(csp, "script-src")).toContain("https://challenges.cloudflare.com");
    expect(csp).not.toContain("frame-ancestors");
  });

  it("ignores non-https or malformed URLs", () => {
    const csp = buildCsp({ EXPO_PUBLIC_SUPABASE_URL: "http://evil.example", EXPO_PUBLIC_RELAY_BACKUP_URL: "not a url" }, []);
    expect(csp).not.toContain("evil.example");
  });
});

describe("admin usage page: 80% alerts (plan §9)", () => {
  const overview: AdminOverview = {
    generated_at: "2026-12-08T00:00:00Z",
    providers: [{ provider: "gemini", requests: 400, tokens: 1_000_000, cooldown_until: null }],
    jobs_24h: { done: 18, deferred: 2 },
    users_at_upload_limit_today: 1,
    errors_24h: 0,
    recent_errors: [],
    events_24h: {},
    database_bytes: 450 * 1_048_576,
    storage_bytes: 10 * 1_048_576,
    monthly_active_users: 12,
    total_users: 30,
  };
  it("flags anything at or above the alert fraction against config caps and budgets", () => {
    const caps = { alertAtFraction: 0.8, supabase: { databaseBytes: 500 * 1_048_576, storageBytes: 1024 * 1_048_576, monthlyActiveUsers: 50_000 } };
    const m = usageMeters(overview, caps);
    expect(m.supabase.filter((x) => x.alert).map((x) => x.id)).toEqual(["db"]);
    expect(m.providers.find((x) => x.id === "gemini:req")).toMatchObject({ used: 400, cap: 450, alert: true });
    expect(m.providers.find((x) => x.id === "gemini:tok")!.alert).toBe(false);
    expect(m.providers.some((x) => x.id.startsWith("cerebras"))).toBe(false); // disabled providers hidden
  });
  it("computes the queued-until-tomorrow rate and formats amounts", () => {
    expect(deferredRate(overview.jobs_24h)).toBeCloseTo(0.1);
    expect(deferredRate({})).toBeNull();
    expect(formatAmount(450 * 1_048_576, "bytes")).toBe("450 MB");
    expect(formatAmount(1_500_000, "tokens")).toBe("1.5M");
  });
});
