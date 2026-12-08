import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { handleRelay } from "../../src/llm/relay/handler";
import type { Admin } from "../../src/llm/relay/supabaseAdmin";
import { handlePage } from "../../src/webpage/handler";

/**
 * Everything the app talks to, on this machine: static hosting for the test build, a small
 * stand-in for Supabase (auth, the PostgREST calls sync uses, RPCs) and both AI relays. The
 * relays run the real handler; only the AI providers behind it are fake.
 *
 * The email picks the scenario, so tests can run in parallel:
 *   ok-…@   AI works          busy-…@ every AI provider is out of quota
 *   relay-…@ the primary relay is down (the backup works)
 */
export const APP_PORT = 4173;
export const API_PORT = 4174;
export const APP_URL = `http://localhost:${APP_PORT}`;
export const API_URL = `http://localhost:${API_PORT}`;

type Row = Record<string, unknown> & { id: string; user_id?: string; synced_at: string };
const tables = new Map<string, Map<string, Row>>();
const stones: Row[] = [];
const deleted = new Set<string>();
let clock = Date.now();
const stamp = () => new Date((clock += 1)).toISOString();
const table = (n: string) => tables.get(n) ?? tables.set(n, new Map()).get(n)!;

export const userIdFor = (email: string) => {
  const h = createHash("sha256").update(email).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const session = (email: string) => {
  const user = { id: userIdFor(email), email, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const exp = Math.floor(Date.now() / 1000) + 86_400;
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email, exp, role: "authenticated" })}.sig`, token_type: "bearer", expires_in: 86_400, expires_at: exp, refresh_token: randomUUID(), user };
};
const claims = (auth: string | undefined): { sub: string; email: string } | null => {
  try {
    return JSON.parse(Buffer.from(auth!.split(" ")[1]!.split(".")[1]!, "base64url").toString());
  } catch {
    return null;
  }
};

/** A fake Groq that quotes the source, so the real citation check passes. */
function fakeProviders(busy: boolean): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    if (busy || !String(url).includes("api.groq.com")) return new Response("quota", { status: 429 }); // Gemini is always "full": exercises the chain
    const prompt = (JSON.parse(String(init.body)) as { messages: { content: string }[] }).messages.map((m) => m.content).join("\n");
    let out: unknown;
    if (prompt.includes('"reviewer_markdown"')) out = { reviewer_markdown: "## Glycolysis\n\n- **Glycolysis** splits glucose. Written by AI.", key_terms: [{ term: "Glycolysis", definition: "Splits glucose" }], subtopics: ["Glycolysis"] };
    else {
      const m = /\[(c\d+)\][^\n]*\n([\s\S]*?)(?:\n\n\[c\d+\]|\n<<<END SOURCE>>>)/.exec(prompt)!;
      const quote = (m[2]!.match(/[^.!?]+[.!?]/) ?? [m[2]!])[0].trim().split(/\s+/).slice(0, 12).join(" ");
      const common = { chunk_id: m[1], source_quote: quote };
      out = {
        flashcards: [1, 2, 3].map((i) => ({ front: `AI card ${i}?`, back: "Answer.", ...common })),
        questions: [1, 2, 3].map((i) => ({ type: "mcq", prompt: `AI question ${i}?`, options: ["Alpha", "Beta", "Gamma", "Delta"], answer: "Alpha", explanation: "Because.", subtopic: "Glycolysis", ...common })),
      };
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage: { prompt_tokens: 10, completion_tokens: 10 } }));
  }) as unknown as typeof fetch;
}

const ARTICLE = `<html><head><title>Osmosis</title></head><body><nav><p>Site menu</p></nav><article><h1>Osmosis</h1>
<p>Osmosis is the movement of water across a selectively permeable membrane. Water moves from a region of low solute concentration to a region of high solute concentration.</p>
<h2>Tonicity</h2><p>Tonicity is the ability of a solution to make a cell gain or lose water. A hypotonic solution is a solution that makes a cell swell. A hypertonic solution is a solution that makes a cell shrink, because water leaves the cell.</p></article></body></html>`;
const decks = new Map<string, { id: string; user: string; lesson: string; title: string; payload: unknown; expires_at: string }>();

/** Busy scenario: every provider's daily budget is used up, so jobs wait for UTC midnight. */
const relayAdmin = (busy: boolean): Admin => ({
  getUserId: async (t) => claims(`Bearer ${t}`)?.sub ?? null,
  rpc: async <T,>() => true as T,
  insert: async () => undefined,
  select: async <T,>() => (busy ? [{ requests: 1e9, input_tokens: 0, output_tokens: 0, cooldown_until: null, cooldown_level: 0 }] : []) as T[],
});
/** Keeps "tomorrow" at least an hour away, whenever the tests run. */
const relayNow = () => (new Date().getUTCHours() === 23 ? Date.now() + 2 * 3_600_000 : Date.now());

async function api(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url!, API_URL);
  const cors = {
    "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
    "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS,HEAD", "access-control-expose-headers": "*",
  };
  const send = (status: number, body?: unknown) => res.writeHead(status, { ...cors, "content-type": "application/json" }).end(body === undefined ? undefined : JSON.stringify(body));
  if (req.method === "OPTIONS") return send(204);
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString();
  const me = claims(req.headers.authorization);

  if (url.pathname === "/relay-b/page") {
    // The real page fetcher; only "the internet" is fake.
    const r = await handlePage(new Request(url, { method: "POST", headers: { origin: APP_URL, authorization: req.headers.authorization ?? "" }, body: raw }), { ALLOWED_ORIGINS: APP_URL, SUPABASE_URL: API_URL, SUPABASE_SERVICE_ROLE_KEY: "svc" }, {
      admin: relayAdmin(false),
      fetch: (async (u: string) => (String(u).includes("/article") ? new Response(ARTICLE, { headers: { "content-type": "text/html" } }) : new Response("login", { status: 403 }))) as unknown as typeof fetch,
    });
    return send(r.status, await r.json());
  }
  if (url.pathname.startsWith("/relay-")) {
    const email = me?.email ?? "";
    if (email.startsWith("relay-") && url.pathname === "/relay-a") return send(503, { message: "function crashed" });
    const r = await handleRelay(new Request(url, { method: req.method, headers: { origin: APP_URL, authorization: req.headers.authorization ?? "" }, body: raw || undefined }), {
      ALLOWED_ORIGINS: APP_URL, SUPABASE_URL: API_URL, SUPABASE_SERVICE_ROLE_KEY: "svc", GROQ_API_KEY: "k", GEMINI_API_KEY: "k",
    }, { admin: relayAdmin(email.startsWith("busy-")), fetch: fakeProviders(email.startsWith("busy-")), log: () => undefined, now: relayNow });
    return send(r.status, await r.json());
  }

  if (url.pathname === "/auth/v1/token") {
    const b = JSON.parse(raw) as { email?: string; password?: string };
    if (!b.email || b.password !== "password123") return send(400, { error: "invalid_grant", error_description: "Invalid login credentials" });
    const s = session(b.email);
    if (!table("profiles").has(s.user.id)) table("profiles").set(s.user.id, { id: s.user.id, display_name: "Test", output_language: "en", daily_reminder_time: null, timezone: "Asia/Manila", created_at: stamp(), updated_at: "2026-01-01T00:00:00Z", synced_at: stamp() });
    return send(200, s);
  }
  if (url.pathname.startsWith("/auth/v1/")) return send(204);
  if (!me) return send(401, { message: "JWT required" });

  if (url.pathname === "/rest/v1/rpc/delete_my_account") {
    for (const t of tables.values()) for (const [id, r] of t) if (r.user_id === me.sub || id === me.sub) t.delete(id);
    deleted.add(me.sub);
    return send(204);
  }
  if (url.pathname === "/rest/v1/rpc/share_deck") {
    const a = JSON.parse(raw) as { p_lesson_id: string; p_title: string; p_payload: unknown };
    if (!table("lessons").has(a.p_lesson_id)) return send(409, { code: "23503", message: "foreign key" });
    const old = [...decks.values()].find((d) => d.user === me.sub && d.lesson === a.p_lesson_id);
    const d = { id: old?.id ?? randomUUID(), user: me.sub, lesson: a.p_lesson_id, title: a.p_title, payload: a.p_payload, expires_at: new Date(Date.now() + 9e9).toISOString() };
    decks.set(d.id, d);
    return send(200, { id: d.id, expires_at: d.expires_at });
  }
  if (url.pathname === "/rest/v1/rpc/get_shared_deck") {
    const d = decks.get((JSON.parse(raw) as { p_id: string }).p_id);
    return send(200, d ? { id: d.id, title: d.title, payload: d.payload, mine: d.user === me.sub, expires_at: d.expires_at } : null);
  }
  if (url.pathname === "/rest/v1/shared_decks") {
    if (req.method === "DELETE") return decks.delete(url.searchParams.get("id")!.slice(3)), send(204);
    return send(200, [...decks.values()].filter((d) => d.user === me.sub && d.lesson === url.searchParams.get("lesson_id")!.slice(3)));
  }
  if (url.pathname.startsWith("/rest/v1/rpc/")) return send(200, false);
  if (url.pathname.startsWith("/storage/v1/object/list/")) return send(200, []);

  const name = url.pathname.replace("/rest/v1/", "");
  const mine = (r: Row) => (name === "profiles" ? r.id === me.sub : r.user_id === me.sub);
  if (req.method === "GET") {
    const since = url.searchParams.get("synced_at")?.replace(/^gte\./, "") ?? /synced_at\.gt\."([^"]+)"/.exec(url.searchParams.get("or") ?? "")?.[1] ?? "";
    const rows = (name === "sync_tombstones" ? stones : [...table(name).values()]).filter((r) => mine(r) && (!since || Date.parse(r.synced_at) >= Date.parse(since)));
    return send(200, rows.sort((a, b) => a.synced_at.localeCompare(b.synced_at)).slice(0, Number(url.searchParams.get("limit") ?? 1000)));
  }
  if (req.method === "POST") {
    const ignore = String(req.headers.prefer).includes("ignore-duplicates");
    for (const r of [JSON.parse(raw)].flat() as Row[]) {
      if (name !== "profiles" && r.user_id !== me.sub) return send(403, { code: "42501", message: `new row violates row-level security policy for table "${name}"` });
      if (!(ignore && table(name).has(r.id))) table(name).set(r.id ?? randomUUID(), { ...r, synced_at: stamp() });
    }
    return send(201);
  }
  if (req.method === "DELETE") {
    for (const id of (url.searchParams.get("id") ?? "").replace(/^in\.\(|\)$/g, "").split(",")) {
      if (!table(name).delete(id.replace(/"/g, ""))) continue;
      stones.push({ id: String(stones.length + 1), user_id: me.sub, table_name: name, row_id: id, synced_at: stamp() });
    }
    return send(204);
  }
  return send(404, {});
}

const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".ttf": "font/ttf", ".wasm": "application/wasm" };

/** Like Cloudflare Pages: real files, otherwise index.html. The CSP comes from its <meta> tag. */
async function app(req: IncomingMessage, res: ServerResponse) {
  const root = path.resolve("dist-e2e");
  const file = path.join(root, decodeURIComponent(new URL(req.url!, APP_URL).pathname));
  const serve = async (f: string) => {
    const body = await readFile(f);
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream", "cache-control": "no-cache" }).end(body);
  };
  if (!file.startsWith(root)) return void res.writeHead(403).end();
  await serve(file).catch(() => serve(path.join(root, "index.html")));
}

/** Test-side view of what reached the server. */
export const rowsOf = async (email: string, name: string): Promise<Record<string, unknown>[]> =>
  (await (await fetch(`${API_URL}/rest/v1/${name}?limit=10000`, { headers: { authorization: `Bearer ${session(email).access_token}` } })).json()) as Record<string, unknown>[];

export default async function globalSetup(): Promise<() => Promise<void>> {
  const servers: Server[] = [];
  for (const [port, handler] of [[APP_PORT, app], [API_PORT, api]] as const) {
    const s = createServer((req, res) => void handler(req, res).catch((e) => res.writeHead(500).end(String(e))));
    await new Promise<void>((ok, no) => s.once("error", no).listen(port, ok));
    servers.push(s);
  }
  return async () => void servers.forEach((s) => (s.closeAllConnections(), s.close()));
}
