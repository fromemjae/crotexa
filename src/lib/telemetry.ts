import { APP } from "@/config/app";
import { TELEMETRY } from "@/config/telemetry";

/**
 * Error and event reporting (plan §3, §4). Sends to Sentry / PostHog when configured; when they
 * are not configured, fail, or hit their free limits, it writes to Supabase's client_errors /
 * events tables instead. Nothing here may carry study content, file text, emails or keys:
 * messages are scrubbed and event properties are limited to short scalar values.
 */

export type ErrorReport = { message: string; stack: string | null; context: Record<string, Scalar> };
export type EventReport = { name: string; props: Record<string, Scalar> };
type Scalar = string | number | boolean | null;

export type TelemetrySinks = {
  /** Third-party first (Sentry / PostHog); return false or throw to fall back. */
  primaryError?: (e: ErrorReport, ids: Ids) => Promise<boolean>;
  primaryEvent?: (e: EventReport, ids: Ids) => Promise<boolean>;
  /** Supabase tables; return false when not possible right now (offline / signed out). */
  fallbackError: (e: ErrorReport, ids: Ids) => Promise<boolean>;
  fallbackEvent: (e: EventReport, ids: Ids) => Promise<boolean>;
};
type Ids = { userId: string | null; deviceId: string };

const REDACTIONS: [RegExp, string][] = [
  [/AIza[0-9A-Za-z_-]{20,}/g, "[key]"],
  [/\b(?:sk|pk|gsk|ghp|eyJ)[A-Za-z0-9_.-]{16,}/g, "[token]"],
  [/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [token]"],
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]"],
  [/([?&](?:key|token|access_token|apikey)=)[^&\s]+/gi, "$1[redacted]"],
];

export function scrub(s: string, max = 2000): string {
  let out = s;
  for (const [re, rep] of REDACTIONS) out = out.replace(re, rep);
  return out.slice(0, max);
}

export function cleanProps(props: Record<string, unknown> = {}): Record<string, Scalar> {
  const out: Record<string, Scalar> = {};
  for (const [k, v] of Object.entries(props).slice(0, 20)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(k)) continue;
    if (typeof v === "number" || typeof v === "boolean" || v === null) out[k] = typeof v === "number" && !Number.isFinite(v) ? null : v;
    else if (typeof v === "string") out[k] = scrub(v, 80);
  }
  return out;
}

export type TelemetryLimits = { maxErrors: number; maxEvents: number; maxQueued: number };

export function createTelemetry(
  sinks: TelemetrySinks,
  getIds: () => Promise<Ids>,
  opts: TelemetryLimits = { maxErrors: TELEMETRY.maxErrorsPerSession, maxEvents: TELEMETRY.maxEventsPerSession, maxQueued: TELEMETRY.maxQueued },
) {
  let enabled = true;
  let errors = 0;
  let events = 0;
  const queue: ({ kind: "error"; r: ErrorReport } | { kind: "event"; r: EventReport })[] = [];
  const seen = new Set<string>();

  const deliver = async (item: (typeof queue)[number]): Promise<boolean> => {
    const ids = await getIds();
    try {
      if (item.kind === "error" && sinks.primaryError && (await sinks.primaryError(item.r, ids))) return true;
      if (item.kind === "event" && sinks.primaryEvent && (await sinks.primaryEvent(item.r, ids))) return true;
    } catch {
      // third-party down or over quota: use Supabase
    }
    try {
      return item.kind === "error" ? await sinks.fallbackError(item.r, ids) : await sinks.fallbackEvent(item.r, ids);
    } catch {
      return false;
    }
  };

  const send = async (item: (typeof queue)[number]) => {
    if (!(await deliver(item))) {
      queue.push(item);
      if (queue.length > opts.maxQueued) queue.shift();
    }
  };

  return {
    setEnabled(v: boolean) {
      enabled = v;
      if (!v) queue.length = 0;
    },
    isEnabled: () => enabled,
    async captureError(error: unknown, context: Record<string, unknown> = {}) {
      if (!enabled || errors >= opts.maxErrors) return;
      const e = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Non-error thrown");
      const message = scrub(`${e.name}: ${e.message}`);
      const key = message.slice(0, 200);
      if (seen.has(key)) return; // one report per distinct error per session
      seen.add(key);
      errors++;
      await send({ kind: "error", r: { message, stack: e.stack ? scrub(e.stack, 10_000) : null, context: cleanProps({ ...context, app_version: APP.version }) } });
    },
    async track(name: string, props: Record<string, unknown> = {}) {
      if (!enabled || events >= opts.maxEvents || !/^[a-z][a-z0-9_]{0,79}$/.test(name)) return;
      events++;
      await send({ kind: "event", r: { name, props: cleanProps(props) } });
    },
    /** Retries queued reports (on reconnect / sign-in). */
    async flush() {
      const items = queue.splice(0, queue.length);
      for (const item of items) await send(item);
    },
    pending: () => queue.length,
  };
}

/* ----------------------------- Sinks used by the app ----------------------------- */

const withTimeout = async (url: string, init: RequestInit, fetchFn: typeof fetch) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TELEMETRY.sendTimeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
};

/** Parses a Sentry DSN into its envelope endpoint. */
export function sentryEndpoint(dsn: string): { url: string; publicKey: string } | null {
  const m = /^https:\/\/([^@]+)@([^/]+)\/(\d+)$/.exec(dsn.trim());
  if (!m) return null;
  return { url: `https://${m[2]}/api/${m[3]}/envelope/?sentry_key=${m[1]}&sentry_version=7`, publicKey: m[1]! };
}

const hex32 = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export function sentrySink(dsn: string, fetchFn: typeof fetch = fetch) {
  const ep = sentryEndpoint(dsn);
  return async (e: ErrorReport, ids: Ids): Promise<boolean> => {
    if (!ep) return false;
    const event_id = hex32();
    const [type, ...rest] = e.message.split(": ");
    const event = {
      event_id,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      release: `cortexa@${APP.version}`,
      environment: process.env.NODE_ENV ?? "production",
      exception: { values: [{ type: type || "Error", value: rest.join(": ") || e.message }] },
      extra: { stack: e.stack, ...e.context },
      user: ids.userId ? { id: ids.userId } : { id: ids.deviceId },
    };
    const body = `${JSON.stringify({ event_id, sent_at: new Date().toISOString(), dsn })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}`;
    const res = await withTimeout(ep.url, { method: "POST", headers: { "content-type": "text/plain;charset=UTF-8" }, body }, fetchFn);
    return res.ok; // 429 (free quota hit) → false → Supabase fallback
  };
}

export function posthogSink(key: string, host: string, fetchFn: typeof fetch = fetch) {
  return async (e: EventReport, ids: Ids): Promise<boolean> => {
    const res = await withTimeout(
      `${host}/capture/`,
      {
        method: "POST",
        headers: { "content-type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ api_key: key, event: e.name, distinct_id: ids.userId ?? ids.deviceId, properties: { ...e.props, $lib: "cortexa" }, timestamp: new Date().toISOString() }),
      },
      fetchFn,
    );
    return res.ok;
  };
}
