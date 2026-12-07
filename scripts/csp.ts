/**
 * Content-Security-Policy for the static app (plan §13 "CSP, HTTPS, HSTS"). Built at export
 * time from the public env, so connect-src lists exactly the hosts this build talks to:
 * Supabase (REST + realtime), both AI relays, Google's Gemini API (BYOK: the student's own key,
 * called from the phone), and the optional Sentry / PostHog / Turnstile hosts.
 *
 * Notes on the allowances:
 *  - 'wasm-unsafe-eval': Tesseract's OCR engine is WebAssembly (no JS eval is allowed).
 *  - style 'unsafe-inline': React Native Web writes element styles at runtime.
 *  - The one inline script (theme before first paint) is allowed by its SHA-256 hash.
 */
export type CspEnv = Partial<
  Record<
    | "EXPO_PUBLIC_SUPABASE_URL"
    | "EXPO_PUBLIC_RELAY_PRIMARY_URL"
    | "EXPO_PUBLIC_RELAY_BACKUP_URL"
    | "EXPO_PUBLIC_SENTRY_DSN"
    | "EXPO_PUBLIC_POSTHOG_HOST"
    | "EXPO_PUBLIC_POSTHOG_KEY"
    | "EXPO_PUBLIC_TURNSTILE_SITE_KEY",
    string
  >
>;

const origin = (u: string | undefined): string | null => {
  if (!u?.trim()) return null;
  try {
    const url = new URL(u.trim());
    return url.protocol === "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1" ? url.origin : null;
  } catch {
    return null;
  }
};

const sentryOrigin = (dsn: string | undefined): string | null => {
  const m = dsn ? /^https:\/\/[^@]+@([^/]+)\//.exec(dsn.trim()) : null;
  return m ? `https://${m[1]}` : null;
};

export const GEMINI_ORIGIN = "https://generativelanguage.googleapis.com";
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";

export function buildCsp(env: CspEnv, inlineScriptHashes: string[], opts: { forMeta?: boolean } = {}): string {
  const supabase = origin(env.EXPO_PUBLIC_SUPABASE_URL);
  const turnstile = Boolean(env.EXPO_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const connect = new Set<string>(["'self'", GEMINI_ORIGIN]);
  if (supabase) {
    connect.add(supabase);
    connect.add(supabase.replace(/^https:/, "wss:").replace(/^http:/, "ws:"));
  }
  for (const u of [env.EXPO_PUBLIC_RELAY_PRIMARY_URL, env.EXPO_PUBLIC_RELAY_BACKUP_URL]) {
    const o = origin(u);
    if (o) connect.add(o);
  }
  const sentry = sentryOrigin(env.EXPO_PUBLIC_SENTRY_DSN);
  if (sentry) connect.add(sentry);
  if (env.EXPO_PUBLIC_POSTHOG_KEY?.trim()) connect.add(origin(env.EXPO_PUBLIC_POSTHOG_HOST) ?? "https://us.i.posthog.com");
  if (turnstile) connect.add(TURNSTILE_ORIGIN);

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", ...inlineScriptHashes.map((h) => `'${h}'`), "'wasm-unsafe-eval'", ...(turnstile ? [TURNSTILE_ORIGIN] : [])]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:"]],
    ["font-src", ["'self'", "data:"]],
    ["connect-src", [...connect]],
    ["worker-src", ["'self'", "blob:"]],
    ["frame-src", turnstile ? [TURNSTILE_ORIGIN] : ["'none'"]],
    ["manifest-src", ["'self'"]],
    ["media-src", ["'self'", "blob:"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
  ];
  // frame-ancestors is ignored in a <meta> policy; the header carries it.
  if (!opts.forMeta) directives.push(["frame-ancestors", ["'none'"]]);
  return directives.map(([k, v]) => `${k} ${v.join(" ")}`).join("; ");
}
