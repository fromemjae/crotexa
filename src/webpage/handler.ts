import { WEBPAGE } from "../config/webpage.ts";
import { clientIp, corsHeaders, sha256, type RelayEnv } from "../llm/relay/handler.ts";
import { supabaseAdmin, type Admin } from "../llm/relay/supabaseAdmin.ts";

/**
 * Fetches one public web page for a signed-in student, because browsers can't read other sites.
 * It returns the HTML unchanged: the phone extracts the text (plan §2 "thin relay"), and nothing
 * is stored.
 *
 * Runs ONLY on the Cloudflare Worker. The address comes from a user, and Workers have no private
 * network to reach; the checks below are the second line of defence, applied to every redirect.
 */
export type PageError = "unauthorized" | "rate_limited" | "bad_url" | "blocked" | "not_found" | "pdf" | "not_a_page" | "too_large" | "unreachable";
export type PageResult = { ok: true; url: string; html: string; plain: boolean } | { ok: false; error: PageError };

/** A public http(s) address with a real host name on a normal port, or null. */
export function publicUrl(input: string, base?: string): URL | null {
  if (input.length > WEBPAGE.maxUrlLength) return null;
  let u: URL;
  try {
    u = new URL(input, base);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.port !== "" || u.username !== "" || u.password !== "") return null;
  // The URL parser turns every IPv4 spelling (decimal, hex, short) into dotted form.
  if (host.startsWith("[") || /^[\d.]+$/.test(host) || !host.includes(".")) return null;
  if (/\.(local|localhost|internal|intranet|lan|home|corp|arpa|onion|test|invalid)$/.test(host)) return null;
  u.hash = "";
  return u;
}

async function readCapped(res: Response): Promise<Uint8Array | null> {
  if (Number(res.headers.get("content-length") ?? 0) > WEBPAGE.maxBytes) return null;
  const reader = res.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > WEBPAGE.maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function decode(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 2048));
  const name = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(name).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes); // unknown charset label
  }
}

export async function fetchPage(input: string, fetchFn: typeof fetch): Promise<PageResult> {
  let url = publicUrl(input);
  if (!url) return { ok: false, error: "bad_url" };
  const signal = AbortSignal.timeout(WEBPAGE.timeoutMs);
  try {
    for (let hop = 0; hop <= WEBPAGE.maxRedirects; hop++) {
      const res: Response = await fetchFn(url.href, {
        redirect: "manual",
        signal,
        headers: { accept: "text/html,application/xhtml+xml,text/plain;q=0.8", "accept-language": "en,fil;q=0.8", "user-agent": "Mozilla/5.0 (compatible; PageReader/1.0)" },
      });
      if (res.status >= 300 && res.status < 400) {
        const next = publicUrl(res.headers.get("location") ?? "", url.href);
        if (!next) return { ok: false, error: "blocked" };
        url = next;
        continue;
      }
      if (res.status === 404 || res.status === 410) return { ok: false, error: "not_found" };
      if (!res.ok) return { ok: false, error: res.status === 401 || res.status === 402 || res.status === 403 || res.status === 429 ? "blocked" : "unreachable" };
      const type = res.headers.get("content-type") ?? "";
      if (/application\/pdf/i.test(type)) return { ok: false, error: "pdf" };
      const plain = /^text\/plain/i.test(type);
      if (!plain && !/text\/html|application\/xhtml\+xml/i.test(type)) return { ok: false, error: "not_a_page" };
      const bytes = await readCapped(res);
      return bytes ? { ok: true, url: url.href, html: decode(bytes, type), plain } : { ok: false, error: "too_large" };
    }
    return { ok: false, error: "blocked" }; // redirect loop
  } catch {
    return { ok: false, error: "unreachable" };
  }
}

const STATUS: Partial<Record<PageError, number>> = { unauthorized: 401, rate_limited: 429, bad_url: 400 };

export async function handlePage(req: Request, env: RelayEnv, deps: { fetch?: typeof fetch; admin?: Admin } = {}): Promise<Response> {
  const cors = corsHeaders(req.headers.get("origin"), env);
  if (!cors) return new Response("Origin not allowed", { status: 403 });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const reply = (r: PageResult) =>
    new Response(JSON.stringify(r), {
      status: r.ok ? 200 : (STATUS[r.error] ?? 422),
      // It's JSON data, never a page of ours: no sniffing, no caching.
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...cors },
    });
  if (req.method !== "POST") return reply({ ok: false, error: "bad_url" });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return reply({ ok: false, error: "unreachable" });

  const fetchFn = deps.fetch ?? (((...a: Parameters<typeof fetch>) => fetch(...a)) as typeof fetch);
  const admin = deps.admin ?? supabaseAdmin(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, fetchFn);
  const { windowSeconds, perUser, perIp } = WEBPAGE.rateLimit;
  const within = (bucket: string, max: number) => admin.rpc<boolean>("relay_rate_limit", { p_bucket: bucket, p_window_seconds: windowSeconds, p_max: max });
  let user: string | null;
  try {
    const ip = clientIp(req);
    if (ip && (await within(`page-ip:${await sha256(ip)}`, perIp)) === false) return reply({ ok: false, error: "rate_limited" });
    const token = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
    user = token ? await admin.getUserId(token) : null;
    if (!user) return reply({ ok: false, error: "unauthorized" });
    if ((await within(`page:${user}`, perUser)) === false) return reply({ ok: false, error: "rate_limited" });
  } catch {
    return reply({ ok: false, error: "unreachable" }); // unlike AI, fail closed: an unlimited page fetcher invites abuse
  }
  const body = (await req.json().catch(() => null)) as { url?: unknown } | null;
  return reply(typeof body?.url === "string" ? await fetchPage(body.url, fetchFn) : { ok: false, error: "bad_url" });
}
