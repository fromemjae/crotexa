// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { WEBPAGE } from "@/config/webpage";
import { parseLink, preparePasted } from "@/features/ingest/linkService";
import { extractArticle } from "@/ingest/parsers/article";
import { cleanTranscript } from "@/ingest/parsers/transcript";
import type { Admin } from "@/llm/relay/supabaseAdmin";
import { fetchPage, handlePage, publicUrl } from "@/webpage/handler";

const para = (n: number) => `Sentence ${n} explains how the cell membrane controls what enters and leaves the living cell. It also protects the parts inside.`;

describe("web article → text", () => {
  it("keeps the article's headings, paragraphs and lists, and drops everything around it", () => {
    const { title, blocks } = extractArticle(`<html><head><title>Cells | Site</title><meta property="og:title" content="Cells &amp; tissues"></head><body class="has-sidebar">
      <nav><ul><li>Home</li></ul></nav><div class="cookie-banner"><p>We use cookies</p></div>
      <article><h1>Cells</h1><p>${para(1)}<sup class="reference">[1]</sup></p><h2>Parts<span class="mw-editsection">[edit]</span></h2>
      <ul><li>Nucleus<ul><li>Nucleolus</li></ul></li><li><p>Ribosome</p></li></ul><p>${para(2)}<br>Next line</p>
      <div class="related-posts"><p>You may also like</p></div><script>alert(1)</script><h2>References</h2><div class="reflist"><p>Smith 2020</p></div></article>
      <footer><p>Copyright</p></footer></body></html>`);
    expect(title).toBe("Cells & tissues");
    expect(blocks.map((b) => b.text)).toEqual(["Cells", para(1), "Parts", "• Nucleus", "• Nucleolus", "Ribosome", expect.stringContaining("Next line")]);
    expect(blocks[2]).toEqual({ kind: "heading", text: "Parts", level: 2 });
  });

  it("drops menus made of links and the site's name in the title, keeps normal lists", () => {
    const menu = `<ul>${["Afrikaans", "Cebuano", "Deutsch", "Ilokano", "Tagalog"].map((l) => `<li><a href="#">${l}</a></li>`).join("")}</ul>`;
    const { title, blocks } = extractArticle(`<head><title>Osmosis - Wikipedia</title></head><body><main><h1>Osmosis</h1>${menu}<p>${para(1)}</p><p>${para(2)}</p><ul><li>Water moves</li><li>Solutes <a href="#">stay</a></li></ul></main></body>`);
    expect(title).toBe("Osmosis");
    expect(blocks.map((b) => b.text)).toEqual(["Osmosis", para(1), para(2), "• Water moves", "• Solutes stay"]);
  });

  it("finds the text when there is no <article>, and in pages made of plain divs", () => {
    const body = [1, 2, 3].map((n) => `<p>${para(n)}</p>`).join("");
    expect(extractArticle(`<body><div id="menu"><p>Menu</p></div><div><div class="x">${body}</div></div></body>`).blocks.map((b) => b.text)).toEqual([para(1), para(2), para(3)]);
    const divs = extractArticle(`<body><div>${para(1)}<br><br>${para(2)}</div></body>`);
    expect(divs.blocks.map((b) => b.text).join(" ")).toContain("Sentence 2");
  });
});

describe("video transcripts", () => {
  it("removes times, caption numbering, sounds and repeats", () => {
    expect(cleanTranscript("0:00\nHello class.\n0:04\n[Music]\n0:07 Today we study cells.\n1:02:03\nToday we study cells.\n")).toBe("Hello class. Today we study cells.");
    expect(cleanTranscript("WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<c>Osmosis</c> moves water.\n\n2\n00:00:04.000 --> 00:00:06.000\nAcross a membrane.")).toBe("Osmosis moves water. Across a membrane.");
    expect(cleanTranscript("4 minutes, 5 secondsDiffusion is passive.")).toBe("Diffusion is passive.");
  });
  it("keeps numbers that are content, and breaks long captions without punctuation", () => {
    expect(cleanTranscript("0:01\n3 phases of matter exist")).toBe("3 phases of matter exist");
    expect(cleanTranscript(Array.from({ length: 400 }, (_, i) => `word${i}`).join(" ")).split("\n\n")).toHaveLength(3);
  });
});

describe("links", () => {
  it("recognises articles and every usual YouTube form", () => {
    for (const u of ["https://youtu.be/dQw4w9WgXcQ?t=3", "youtube.com/watch?v=dQw4w9WgXcQ&list=x", "https://m.youtube.com/shorts/dQw4w9WgXcQ"]) expect(parseLink(u)).toEqual({ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", kind: "youtube" });
    expect(parseLink(" en.wikipedia.org/wiki/Cell ")).toEqual({ url: "https://en.wikipedia.org/wiki/Cell", kind: "web" });
    for (const bad of ["", "hello", "two words.com x", "javascript:alert(1)", "file:///etc/passwd"]) expect(parseLink(bad)).toBeNull();
  });
  it("turns pasted text into a lesson source that remembers its link", async () => {
    const f = await preparePasted(`0:00\n${para(1)}\n0:09\n${para(2)}`, parseLink("https://youtu.be/dQw4w9WgXcQ"));
    expect(f).toMatchObject({ kind: "youtube", sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", blob: null });
    expect(f.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(f.parts[0]!.chunks[0]!.text).not.toContain("0:09");
    await expect(preparePasted("too short", null)).rejects.toMatchObject({ code: "too_short" });
  });
});

describe("page fetcher (Cloudflare Worker)", () => {
  const html = (body = "<p>ok</p>", headers: Record<string, string> = {}) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });
  const redirect = (to: string) => new Response(null, { status: 302, headers: { location: to } });

  it("refuses private, local and odd addresses however they are written", () => {
    for (const bad of [
      "http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://127.1/", "http://169.254.169.254/latest/meta-data", "http://10.0.0.5", "http://[::1]/", "http://[::ffff:127.0.0.1]/",
      "http://localhost/", "http://localhost./", "http://metadata.google.internal/", "http://printer.local", "http://router", "https://user:pw@example.com/", "https://example.com:8443/", "ftp://example.com/", "file:///etc/passwd",
      `https://example.com/${"a".repeat(WEBPAGE.maxUrlLength)}`,
    ]) expect(publicUrl(bad), bad).toBeNull();
    expect(publicUrl("https://en.wikipedia.org/wiki/Cell#Parts")!.href).toBe("https://en.wikipedia.org/wiki/Cell");
  });

  it("checks every redirect, not only the first address", async () => {
    const seen: string[] = [];
    const hop = (map: Record<string, Response>) => (async (u: string) => (seen.push(u), map[u] ?? html())) as unknown as typeof fetch;
    expect(await fetchPage("https://a.com/", hop({ "https://a.com/": redirect("http://169.254.169.254/") }))).toEqual({ ok: false, error: "blocked" });
    expect(seen).toEqual(["https://a.com/"]);
    expect(await fetchPage("https://b.com/", hop({ "https://b.com/": redirect("/new") }))).toMatchObject({ ok: true, url: "https://b.com/new" });
    expect(await fetchPage("https://c.com/", (async () => redirect("https://c.com/")) as unknown as typeof fetch)).toEqual({ ok: false, error: "blocked" });
  });

  it("explains what went wrong, and stops reading huge pages", async () => {
    const get = (r: Response | Error) => fetchPage("https://a.com/", (async () => (r instanceof Error ? Promise.reject(r) : r)) as unknown as typeof fetch);
    expect(await get(new Response("%PDF", { headers: { "content-type": "application/pdf" } }))).toMatchObject({ error: "pdf" });
    expect(await get(new Response("", { status: 404 }))).toMatchObject({ error: "not_found" });
    expect(await get(new Response("", { status: 403 }))).toMatchObject({ error: "blocked" });
    expect(await get(new Response("{}", { headers: { "content-type": "application/json" } }))).toMatchObject({ error: "not_a_page" });
    expect(await get(new TypeError("dns"))).toMatchObject({ error: "unreachable" });
    expect(await get(html("x".repeat(WEBPAGE.maxBytes + 1)))).toMatchObject({ error: "too_large" });
    const latin = new Response(new Uint8Array([0x53, 0x65, 0xf1, 0x6f, 0x72]), { headers: { "content-type": "text/html; charset=iso-8859-1" } });
    expect(await get(latin)).toMatchObject({ html: "Señor" });
  });

  it("serves signed-in students from the app's own sites, within limits, and fails closed", async () => {
    const env = { ALLOWED_ORIGINS: "https://app.test", SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "s" };
    const admin = (allowed = true, down = false) => ({ getUserId: async (t: string) => (t === "good" ? "u1" : null), rpc: async () => (down ? Promise.reject(new Error("down")) : allowed) }) as unknown as Admin;
    const ask = async (a: Admin, token = "good", origin = "https://app.test") => {
      let fetched = 0;
      const req = new Request("https://w.test/page", { method: "POST", headers: { origin, authorization: `Bearer ${token}`, "cf-connecting-ip": "1.2.3.4" }, body: JSON.stringify({ url: "https://a.com" }) });
      const res = await handlePage(req, env, { admin: a, fetch: (async () => (fetched++, html())) as unknown as typeof fetch });
      return [res.status, fetched];
    };
    expect(await ask(admin())).toEqual([200, 1]);
    expect(await ask(admin(), "bad")).toEqual([401, 0]);
    expect(await ask(admin(false))).toEqual([429, 0]);
    expect(await ask(admin(true, true))).toEqual([422, 0]);
    expect(await ask(admin(), "good", "https://evil.test")).toEqual([403, 0]);
  });
});
