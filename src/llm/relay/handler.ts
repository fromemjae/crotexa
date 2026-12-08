import { RELAY } from "../../config/relay.ts";
import { buildProviders } from "../adapters.ts";
import type { PipelineDeps } from "../pipeline.ts";
import { resolveProviderConfigs } from "../providers.config.ts";
import { runStep } from "../steps.ts";
import { MemoryUsageStore } from "../usage.ts";
import { RelayRequestSchema, type RelayRequest, type RelayError, type RelayErrorCode } from "./protocol.ts";
import { ResilientUsageStore, SupabaseUsageStore, supabaseAdmin, type Admin } from "./supabaseAdmin.ts";

/**
 * The AI relay (plan §5.3, §9): one handler, two hosts (supabase/functions/ai-relay and
 * workers/ai-relay). It holds the provider keys, checks the student's login and daily limit,
 * runs one pipeline step through the free provider chain, and returns validated, citation-
 * checked JSON. It stores nothing but usage counters and a job log: the app saves results.
 */

export type RelayEnv = Record<string, string | undefined>;
export type RelayDeps = { fetch?: typeof fetch; now?: () => number; admin?: Admin; log?: (msg: string, data?: unknown) => void };

/** Survives between requests within one isolate (budget fallback when the DB is unreachable). */
const isolateUsage = new MemoryUsageStore();

export function corsHeaders(origin: string | null, env: RelayEnv): Record<string, string> | null {
  const allowed = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
  if (!origin) return {}; // non-browser caller (curl, health checks): no CORS headers needed
  if (!allowed.includes(origin)) return null;
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, GET, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, x-client-info, apikey",
    "access-control-max-age": "86400",
    vary: "origin",
  };
}

/** The caller's IP as the host reports it (Cloudflare, then Supabase's proxy). */
export function clientIp(req: Request): string | null {
  return req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? null;
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

const STEP_COLUMN = { call1: "call1_reviewer", call2: "call2_items", regenerate_item: "regenerate_item", ocr: "ocr" } as const;

export async function handleRelay(req: Request, env: RelayEnv, deps: RelayDeps = {}): Promise<Response> {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((msg: string, data?: unknown) => console.log(JSON.stringify({ msg, ...(data ? { data } : {}) })));
  const cors = corsHeaders(req.headers.get("origin"), env);
  if (!cors) return json({ error: "forbidden_origin", message: "Origin not allowed" } satisfies RelayError, 403, {});
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

  const fail = (status: number, error: RelayErrorCode, message: string, extra: Partial<RelayError> = {}) =>
    json({ error, message, ...extra } satisfies RelayError, status, cors);

  const configs = resolveProviderConfigs(env);
  const providers = buildProviders(configs, env, deps.fetch ?? fetch);
  if (req.method === "GET") return json({ ok: true, providers: providers.map((p) => p.id) }, 200, cors);
  if (req.method !== "POST") return fail(405, "bad_request", "Use POST");
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return fail(500, "server_error", "Relay is missing SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");

  const admin = deps.admin ?? supabaseAdmin(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, deps.fetch ?? fetch);
  const { windowSeconds, perUser, perIp } = RELAY.rateLimit;
  const limited = async (bucket: string, max: number) => {
    try {
      return (await admin.rpc<boolean>("relay_rate_limit", { p_bucket: bucket, p_window_seconds: windowSeconds, p_max: max })) === false;
    } catch (e) {
      log("rate_limit_unavailable", String(e)); // fail open: daily quotas and provider budgets still apply
      return false;
    }
  };
  const tooFast = () => fail(429, "rate_limited", "Too many requests. Wait a minute and try again.", { run_after: new Date(now() + windowSeconds * 1000).toISOString() });

  // --- Burst limit per IP (plan §13), checked before any other work. The IP is hashed. ---
  const ip = clientIp(req);
  if (ip && (await limited(`ip:${await sha256(ip)}`, perIp))) return tooFast();

  // --- Login (plan §13: require login before any AI call) ---
  const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return fail(401, "unauthorized", "Sign in to use AI");
  let userId: string | null;
  try {
    userId = await admin.getUserId(token);
  } catch (e) {
    log("auth_unavailable", String(e));
    return fail(503, "server_error", "Sign-in service unavailable");
  }
  if (!userId) return fail(401, "unauthorized", "Your session expired. Sign in again.");
  if (await limited(`user:${userId}`, perUser)) return tooFast();

  // --- Body ---
  const raw = await req.text();
  if (raw.length > RELAY.maxBodyBytes) return fail(413, "bad_request", "Source too long for one lesson");
  let body: RelayRequest;
  try {
    const parsed = RelayRequestSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return fail(400, "bad_request", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 400));
    body = parsed.data;
  } catch {
    return fail(400, "bad_request", "Body must be JSON");
  }

  // --- Per-user daily limit on the shared quota (plan §6) ---
  const kind = body.step === "call1" ? "upload" : "ai_call";
  const limit = kind === "upload" ? RELAY.userDaily.uploads : RELAY.userDaily.aiCalls;
  const adjust = (delta: number) => admin.rpc<boolean>("adjust_user_quota", { p_user: userId, p_kind: kind, p_limit: limit, p_delta: delta });
  try {
    if (!(await adjust(1))) {
      return fail(429, "user_quota", kind === "upload" ? `You've used today's ${limit} free AI uploads.` : `You've used today's ${limit} free AI actions.`, {
        run_after: new Date(Date.UTC(new Date(now()).getUTCFullYear(), new Date(now()).getUTCMonth(), new Date(now()).getUTCDate() + 1)).toISOString(),
      });
    }
  } catch (e) {
    log("quota_unavailable", String(e)); // fail open: provider budgets still cap total spend
  }

  // --- Generate ---
  const usage = new ResilientUsageStore(new SupabaseUsageStore(admin), isolateUsage, (e) => log("usage_store_fallback", String(e)));
  const pipeline: PipelineDeps = {
    providers,
    router: {
      usage, now, timeoutMs: RELAY.providerTimeoutMs, cooldownMs: RELAY.cooldownBaseMs, maxCooldownMs: RELAY.cooldownMaxMs,
      // Without this a provider that always fails stays invisible while the next one covers for it.
      log: (a) => a.outcome === "error" && log("provider_error", { step: body.step, provider: a.provider, model: a.model, error: a.error }),
    },
  };
  const started = new Date(now()).toISOString();
  const lessonId = "lesson_id" in body ? body.lesson_id : null;
  const jobLog = async (row: Record<string, unknown>) => {
    if (!lessonId) return; // OCR runs before a lesson exists; provider_usage still counts it
    await admin
      .insert("generation_jobs", { user_id: userId, lesson_id: lessonId, step: STEP_COLUMN[body.step], started_at: started, finished_at: new Date(now()).toISOString(), ...row })
      .catch((e) => log("job_log_failed", String(e))); // e.g. the lesson hasn't synced yet
  };

  const result = await runStep(body, pipeline);

  if (!result.ok) {
    await adjust(-1).catch(() => undefined); // don't charge the student for our outage
    const runAfter = new Date(result.retryAt).toISOString();
    await jobLog({ status: result.reason === "exhausted" ? "deferred" : "failed", attempts: result.attempts, error: result.detail.slice(0, 500), run_after: runAfter });
    log("generation_unavailable", { step: body.step, reason: result.reason, detail: result.detail });
    return result.reason === "exhausted"
      ? fail(429, "all_providers_busy", "Free AI is busy right now.", { run_after: runAfter })
      : fail(502, "generation_failed", "The AI couldn't produce a valid result. Try again.", { run_after: runAfter });
  }

  const total = result.usage.reduce((a, u) => ({ i: a.i + u.inputTokens, o: a.o + u.outputTokens }), { i: 0, o: 0 });
  await jobLog({ status: "done", attempts: result.attempts, provider: result.usage.at(-1)?.provider, model: result.usage.at(-1)?.model, input_tokens: total.i, output_tokens: total.o });
  return json({ ok: true, step: body.step, result: result.payload, provider: result.usage.at(-1)?.provider ?? null }, 200, cors);
}
