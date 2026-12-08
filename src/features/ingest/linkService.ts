import { env } from "@/config/env";
import { WEBPAGE } from "@/config/webpage";
import { supabase } from "@/data/remote/supabase";
import { extractArticle } from "@/ingest/parsers/article";
import { textToBlocks } from "@/ingest/parsers/plainText";
import { cleanTranscript, youtubeId } from "@/ingest/parsers/transcript";
import { countWords } from "@/ingest/text";
import { IngestError } from "@/ingest/types";
import type { PageResult } from "@/webpage/handler";
import { isOnline } from "@/lib/platform/network";

import { prepareBlocks, type PreparedFile } from "./ingestService";

/** Links and pasted text (plan §8.A): an article, a video's transcript, or anything copied. */
export type ParsedLink = { url: string; kind: "web" | "youtube" };

export function parseLink(input: string): ParsedLink | null {
  const t = input.trim();
  if (!t || /\s/.test(t)) return null;
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || !u.hostname.includes(".") || t.length > WEBPAGE.maxUrlLength) return null;
    const id = youtubeId(u);
    return id ? { url: `https://www.youtube.com/watch?v=${id}`, kind: "youtube" } : { url: u.href, kind: "web" };
  } catch {
    return null;
  }
}

/** The Worker fetches pages; without it (or an account) the student pastes the text instead. */
export const canFetchPages = (signedIn: boolean) => Boolean(signedIn && supabase && env.relayBackupUrl);

export async function prepareArticle(url: string, fetchFn: typeof fetch = fetch): Promise<{ file: PreparedFile; title: string }> {
  if (!isOnline()) throw new IngestError("page_offline", "offline");
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token || !env.relayBackupUrl) throw new IngestError("page_failed", "no fetcher");
  let page: PageResult;
  try {
    const res = await fetchFn(`${env.relayBackupUrl.replace(/\/$/, "")}${WEBPAGE.path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(WEBPAGE.timeoutMs + 5_000),
    });
    page = (await res.json()) as PageResult;
  } catch {
    throw new IngestError("page_failed", "fetcher unreachable");
  }
  if (!page.ok) {
    const code = page.error === "pdf" ? "page_pdf" : page.error === "not_found" ? "page_missing" : page.error === "rate_limited" ? "page_wait" : "page_failed";
    throw new IngestError(code, page.error ?? "unknown");
  }
  const { title, blocks } = page.plain ? { title: "", blocks: textToBlocks(page.html) } : extractArticle(page.html);
  if (blocks.reduce((n, b) => n + countWords(b.text), 0) < WEBPAGE.minWords) throw new IngestError("page_failed", "too little text");
  const name = title || new URL(page.url).hostname;
  return { file: await prepareBlocks(blocks, { name, kind: "web", sourceUrl: page.url }), title: name };
}

export async function preparePasted(text: string, link: ParsedLink | null): Promise<PreparedFile> {
  const video = link?.kind === "youtube";
  const blocks = textToBlocks(video ? cleanTranscript(text) : text);
  if (blocks.reduce((n, b) => n + countWords(b.text), 0) < 15) throw new IngestError("too_short", "short");
  return prepareBlocks(blocks, { name: "Pasted text", kind: link?.kind ?? "txt", sourceUrl: link?.url ?? null });
}
