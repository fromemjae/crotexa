import { extractJson, repairPrompt } from "./json.ts";
import { nextUtcMidnight, utcDay, type UsageStore } from "./usage.ts";
import { ProviderError, type AttemptLog, type LlmRequest, type Provider, type Task } from "./types.ts";

export type Parse<T> = (json: unknown) => { ok: true; data: T } | { ok: false; error: string };

export type RouterOptions = {
  usage: UsageStore;
  now?: () => number;
  timeoutMs?: number;
  /** Base cooldown after a 429/5xx; doubles per consecutive failure up to maxCooldownMs. */
  cooldownMs?: number;
  maxCooldownMs?: number;
  log?: (entry: AttemptLog) => void;
};

export type RouterResult<T> =
  | { ok: true; data: T; provider: string; model: string; attempts: AttemptLog[]; inputTokens: number; outputTokens: number }
  | {
      ok: false;
      /** exhausted: every provider is over budget or cooling down. failed: they answered, but badly. */
      reason: "exhausted" | "failed";
      /** When trying again could succeed (cooldown end, or the next UTC midnight). */
      retryAt: number;
      attempts: AttemptLog[];
    };

/** Character-based token estimate for budget accounting when a provider omits usage. */
const estimateTokens = (s: string) => Math.ceil(s.length / 4);

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fn(ctrl.signal);
  } catch (e) {
    if (ctrl.signal.aborted) throw new ProviderError(504, `timeout after ${ms} ms`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The free-provider router (plan §5.2–5.3). Walks the chain in order, skipping providers that
 * are disabled for the task, can't see images, are over their daily budget, or cooling down.
 * Each answer is parsed + validated; an invalid one gets exactly one "fix this JSON" retry on
 * the same provider, then the router moves on. 429/5xx start an exponential cooldown.
 */
export async function generate<T>(task: Task, req: LlmRequest, parse: Parse<T>, shape: string, providers: Provider[], opts: RouterOptions): Promise<RouterResult<T>> {
  const now = opts.now ?? Date.now;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const base = opts.cooldownMs ?? 60_000;
  const max = opts.maxCooldownMs ?? 3_600_000;
  const attempts: AttemptLog[] = [];
  const log = (a: AttemptLog) => {
    attempts.push(a);
    opts.log?.(a);
  };
  let earliestCooldown = Infinity;
  let sawFailure = false;

  for (const p of providers) {
    const meta = { provider: p.id, model: p.model };
    if (!p.tasks.includes(task)) {
      log({ ...meta, outcome: "skipped_task" });
      continue;
    }
    if (req.images?.length && !p.supportsImages) {
      log({ ...meta, outcome: "skipped_images" });
      continue;
    }
    const day = utcDay(now());
    const state = await opts.usage.get(p.id, day);
    if (state.cooldownUntil && state.cooldownUntil > now()) {
      earliestCooldown = Math.min(earliestCooldown, state.cooldownUntil);
      log({ ...meta, outcome: "skipped_cooldown" });
      continue;
    }
    if (state.requests >= p.budget.dailyRequests || state.tokens >= p.budget.dailyTokens) {
      log({ ...meta, outcome: "skipped_budget" });
      continue;
    }

    const call = async (r: LlmRequest) => {
      const started = now();
      const res = await withTimeout((signal) => p.call(r, signal), timeoutMs);
      const inputTokens = res.inputTokens || estimateTokens(r.system + r.prompt);
      const outputTokens = res.outputTokens || estimateTokens(res.text);
      await opts.usage.record(p.id, day, { requests: 1, inputTokens, outputTokens });
      return { ...res, inputTokens, outputTokens, latencyMs: now() - started };
    };

    try {
      const first = await call(req);
      let parsed = parse(extractJson(first.text));
      let input = first.inputTokens;
      let output = first.outputTokens;
      if (!parsed.ok) {
        log({ ...meta, outcome: "invalid_json", latencyMs: first.latencyMs, error: parsed.error.slice(0, 200) });
        const fix = await call({ system: req.system, prompt: repairPrompt(first.text, parsed.error, shape), temperature: 0, maxOutputTokens: req.maxOutputTokens });
        input += fix.inputTokens;
        output += fix.outputTokens;
        parsed = parse(extractJson(fix.text));
        if (!parsed.ok) {
          sawFailure = true;
          log({ ...meta, outcome: "invalid_json", error: `after repair: ${parsed.error.slice(0, 200)}` });
          continue;
        }
        log({ ...meta, outcome: "repaired" });
      }
      if (state.cooldownLevel > 0) await opts.usage.setCooldown(p.id, null, 0);
      log({ ...meta, outcome: "ok", latencyMs: first.latencyMs, inputTokens: input, outputTokens: output });
      return { ok: true, data: parsed.data, provider: p.id, model: p.model, attempts, inputTokens: input, outputTokens: output };
    } catch (e) {
      const err = e instanceof ProviderError ? e : new ProviderError(500, e instanceof Error ? e.message : String(e));
      // The failed request still counts against the daily budget (OpenRouter bills failures).
      await opts.usage.record(p.id, day, { requests: 1, inputTokens: 0, outputTokens: 0 });
      if (err.isRateLimit || err.isServerError) {
        const level = state.cooldownLevel + 1;
        const until = now() + Math.min(base * 2 ** (level - 1), max);
        await opts.usage.setCooldown(p.id, until, level);
        earliestCooldown = Math.min(earliestCooldown, until);
      } else {
        sawFailure = true;
      }
      log({ ...meta, outcome: "error", error: `${err.status}: ${err.message.slice(0, 200)}` });
    }
  }

  const midnight = nextUtcMidnight(now());
  if (sawFailure) return { ok: false, reason: "failed", retryAt: Math.min(earliestCooldown, now() + 60_000), attempts };
  return { ok: false, reason: "exhausted", retryAt: Number.isFinite(earliestCooldown) ? Math.min(earliestCooldown, midnight) : midnight, attempts };
}
