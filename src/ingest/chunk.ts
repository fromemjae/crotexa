import { INGEST } from "@/config/ingest";

import { countWords, dehyphenate, normalizeText, reflowLines } from "./text";
import type { Block, Chunk } from "./types";

type ChunkConfig = { targetWords: number; maxWords: number; minWords: number; maxChars: number };
const DEFAULTS: ChunkConfig = { ...INGEST.chunk, maxChars: INGEST.maxChunkChars };

/** Splits an over-long paragraph at sentence boundaries. */
function splitParagraph(text: string, maxWords: number): string[] {
  if (countWords(text) <= maxWords) return [text];
  const sentences = text.match(/[^.!?]+(?:[.!?]+["')\]]*\s*|$)/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && countWords(cur + s) > maxWords) {
      out.push(cur.trim());
      cur = "";
    }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  // A single giant "sentence" (no punctuation): hard-split by words.
  return out.flatMap((p) => {
    const words = p.split(/\s+/);
    if (words.length <= maxWords) return [p];
    const parts: string[] = [];
    for (let i = 0; i < words.length; i += maxWords) parts.push(words.slice(i, i + maxWords).join(" "));
    return parts;
  });
}

/**
 * Heading-based chunking (plan §6): each heading starts a section; sections larger than
 * `maxWords` split at paragraph (then sentence) boundaries near `targetWords`; tiny sections
 * merge into the next one so the AI never gets a two-line chunk.
 */
export function chunkBlocks(blocks: Block[], cfg: ChunkConfig = DEFAULTS): Chunk[] {
  type Section = { heading: string | null; paras: { text: string; page?: number }[] };
  const sections: Section[] = [];
  let current: Section = { heading: null, paras: [] };
  const headingTrail: string[] = [];

  for (const b of blocks) {
    const text = normalizeText(b.kind === "text" ? reflowLines(dehyphenate(b.text)) : dehyphenate(b.text));
    if (!text) continue;
    if (b.kind === "heading") {
      if (current.paras.length || current.heading) sections.push(current);
      headingTrail.length = Math.max(0, b.level - 1);
      headingTrail[b.level - 1] = text;
      current = { heading: headingTrail.filter(Boolean).slice(-2).join(" › "), paras: [] };
    } else {
      current.paras.push({ text, page: b.page });
    }
  }
  if (current.paras.length || current.heading) sections.push(current);

  const chunks: Chunk[] = [];
  for (const s of sections) {
    const paras = s.paras.flatMap((p) => splitParagraph(p.text, cfg.maxWords).map((t) => ({ text: t, page: p.page })));
    if (paras.length === 0) continue;
    let buf: typeof paras = [];
    let words = 0;
    const flush = () => {
      if (!buf.length) return;
      const text = buf.map((p) => p.text).join("\n\n").slice(0, cfg.maxChars);
      const pages = [...new Set(buf.map((p) => p.page).filter((p): p is number => p !== undefined))];
      chunks.push({ heading: s.heading, text, words: countWords(text), pages });
      buf = [];
      words = 0;
    };
    for (const p of paras) {
      const w = countWords(p.text);
      if (words > 0 && words + w > cfg.targetWords && words >= cfg.minWords) flush();
      buf.push(p);
      words += w;
    }
    flush();
  }

  // Merge chunks below minWords into a neighbour (prefer the next one, same heading first).
  const merged: Chunk[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]!;
    const next = chunks[i + 1];
    if (c.words < cfg.minWords && next && c.words + next.words <= cfg.maxWords) {
      chunks[i + 1] = {
        heading: c.heading && next.heading && c.heading !== next.heading ? c.heading : (c.heading ?? next.heading),
        text: (c.heading && next.heading && c.heading !== next.heading ? `${c.text}\n\n${next.heading}\n${next.text}` : `${c.text}\n\n${next.text}`).slice(0, cfg.maxChars),
        words: c.words + next.words,
        pages: [...new Set([...c.pages, ...next.pages])],
      };
      continue;
    }
    const prev = merged[merged.length - 1];
    if (c.words < cfg.minWords && prev && prev.words + c.words <= cfg.maxWords) {
      prev.text = `${prev.text}\n\n${c.heading && c.heading !== prev.heading ? `${c.heading}\n` : ""}${c.text}`.slice(0, cfg.maxChars);
      prev.words += c.words;
      prev.pages = [...new Set([...prev.pages, ...c.pages])];
      continue;
    }
    merged.push(c);
  }
  return merged;
}

export type SourcePart = { chunks: Chunk[]; words: number; pageCount: number };

/**
 * Splits chunks into parts that each fit the per-source caps (plan §6: "Bigger files are
 * split into multiple lessons"). A file under the caps returns one part.
 */
export function splitIntoParts(
  chunks: Chunk[],
  totalPages: number,
  caps: { maxWords: number; maxPages: number } = { maxWords: INGEST.maxWordsPerSource, maxPages: INGEST.maxPagesPerSource },
): SourcePart[] {
  const parts: SourcePart[] = [];
  let cur: Chunk[] = [];
  let words = 0;
  let pages = new Set<number>();
  const close = () => {
    if (!cur.length) return;
    parts.push({ chunks: cur, words, pageCount: pages.size || (parts.length === 0 && totalPages <= caps.maxPages ? totalPages : 1) });
    cur = [];
    words = 0;
    pages = new Set();
  };
  for (const c of chunks) {
    const nextPages = new Set([...pages, ...c.pages]);
    if (cur.length && (words + c.words > caps.maxWords || nextPages.size > caps.maxPages)) close();
    cur.push(c);
    words += c.words;
    c.pages.forEach((p) => pages.add(p));
  }
  close();
  // Single-part files keep the document's real page count (clamped to the DB check).
  if (parts.length === 1) parts[0]!.pageCount = Math.min(totalPages, caps.maxPages);
  return parts;
}
