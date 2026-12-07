import { INGEST } from "@/config/ingest";

import { stripRepeatedLines } from "../text";
import type { Block } from "../types";

/** A positioned text run from pdf.js `getTextContent()` (y grows upward, PDF units). */
export type PdfItem = { str: string; x: number; y: number; size: number; bold: boolean };

type Line = { text: string; y: number; size: number; bold: boolean };

/** Groups runs into visual lines (same baseline ± half a font size), left to right. */
export function itemsToLines(items: PdfItem[]): Line[] {
  const sorted = items.filter((i) => i.str.trim() || i.str === " ").sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: (Line & { parts: PdfItem[] })[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, it.size * 0.5)) {
      last.parts.push(it);
      last.size = Math.max(last.size, it.size);
      last.bold = last.bold && it.bold;
    } else {
      lines.push({ text: "", y: it.y, size: it.size, bold: it.bold, parts: [it] });
    }
  }
  return lines
    .map((l) => {
      const parts = l.parts.sort((a, b) => a.x - b.x);
      let text = "";
      for (const p of parts) text += text && !text.endsWith(" ") && !p.str.startsWith(" ") ? ` ${p.str}` : p.str;
      return { text: text.replace(/\s+/g, " ").trim(), y: l.y, size: l.size, bold: l.bold };
    })
    .filter((l) => l.text);
}

/** Character-weighted median font size: the body text size. */
export function bodyFontSize(lines: Line[]): number {
  const sizes = lines.flatMap((l) => Array(Math.min(l.text.length, 200)).fill(Math.round(l.size * 10) / 10) as number[]);
  if (!sizes.length) return 10;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)]!;
}

function looksLikeHeading(l: Line, body: number): number | null {
  const words = l.text.split(/\s+/).length;
  if (words > 14 || /[.;,]$/.test(l.text) || !/\p{L}/u.test(l.text)) return null;
  const ratio = l.size / body;
  if (ratio >= 1.6) return 1;
  if (ratio >= 1.3) return 2;
  if (ratio >= 1.12) return 3;
  if (l.bold && words <= 10) return 3;
  return null;
}

/**
 * Turns per-page runs into heading/paragraph blocks: strips running headers/footers and page
 * numbers, detects headings by font size (relative to the body size) or bold short lines, and
 * joins lines into paragraphs using vertical gaps.
 */
export function pagesToBlocks(pages: PdfItem[][]): Block[] {
  const pageLines = pages.map(itemsToLines);
  const keptText = stripRepeatedLines(
    pageLines.map((ls) => ls.map((l) => l.text)),
    INGEST.repeatedLineShare,
  );
  const kept = pageLines.map((ls, i) => {
    const allowed = [...(keptText[i] ?? [])];
    return ls.filter((l) => {
      const at = allowed.indexOf(l.text);
      if (at === -1) return false;
      allowed.splice(at, 1);
      return true;
    });
  });
  const body = bodyFontSize(kept.flat());

  const blocks: Block[] = [];
  kept.forEach((lines, pageIndex) => {
    const page = pageIndex + 1;
    let para: string[] = [];
    let prev: Line | null = null;
    const flush = () => {
      if (para.length) blocks.push({ kind: "text", text: para.join("\n"), page });
      para = [];
    };
    for (const l of lines) {
      const level = looksLikeHeading(l, body);
      if (level) {
        flush();
        const last = blocks[blocks.length - 1];
        // A heading wrapped over two lines: merge with the previous heading line.
        if (last?.kind === "heading" && last.page === page && last.level === level && prev && prev.y - l.y < l.size * 1.8) {
          last.text = `${last.text} ${l.text}`;
        } else {
          blocks.push({ kind: "heading", text: l.text, level, page });
        }
      } else {
        const gap = prev ? prev.y - l.y : 0;
        if (prev && gap > Math.max(l.size, body) * 1.75) flush();
        if (/^[•▪●◦\-–*]\s|^\d{1,2}[.)]\s/.test(l.text)) flush();
        para.push(l.text);
      }
      prev = l;
    }
    flush();
  });
  return blocks;
}
