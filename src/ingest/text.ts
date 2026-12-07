/** Pure text helpers shared by every parser. No DOM, no platform APIs (unit-tested in Node). */

export function countWords(text: string): number {
  const m = text.trim().match(/\S+/g);
  return m ? m.length : 0;
}

/** Collapses whitespace, normalises quotes/dashes/ligatures and strips control characters. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/­/g, "") // soft hyphen
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
}

/** Joins words broken across lines with a hyphen: "photo-\nsynthesis" → "photosynthesis". */
export function dehyphenate(text: string): string {
  return text.replace(/(\p{Ll})-\n(\p{Ll})/gu, "$1$2");
}

/** Page-number shapes: "3", "- 3 -", "Page 3", "Page 3 of 10", "3 / 10", "p. 3". */
const PAGE_NUMBER = /^(?:[-–—]\s*)?(?:page|p\.?|pg\.?)?\s*\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?(?:\s*[-–—])?$/i;

export function isPageNumber(line: string): boolean {
  return PAGE_NUMBER.test(line.trim());
}

/** Canonical form used to spot repeated headers/footers (digits ignored: "Page 3" ≈ "Page 4"). */
export function lineSignature(line: string): string {
  return line.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

/**
 * Removes running headers/footers and bare page numbers. A header/footer is a short line in
 * the top or bottom lines of a page whose signature repeats on at least `share` of pages;
 * body lines are never dropped, however often they repeat. `pages` is lines per page.
 */
export function stripRepeatedLines(pages: string[][], share: number): string[][] {
  // Top/bottom 2 lines, or 1 on very short pages so a 3-line page keeps its middle.
  const atEdge = (i: number, len: number) => {
    const edge = Math.max(1, Math.min(2, Math.floor(len / 3)));
    return i < edge || i >= len - edge;
  };
  const seen = new Map<string, number>();
  for (const page of pages) {
    const sigs = new Set(page.filter((_, i) => atEdge(i, page.length)).map(lineSignature));
    for (const sig of sigs) if (sig) seen.set(sig, (seen.get(sig) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * share));
  return pages.map((page) =>
    page.filter((line, i) => {
      if (isPageNumber(line)) return false;
      if (pages.length < 3 || !atEdge(i, page.length)) return true;
      const sig = lineSignature(line);
      return !(sig.length <= 120 && (seen.get(sig) ?? 0) >= threshold);
    }),
  );
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', bull: "•" };

/** Decodes HTML/XML entities (named subset + numeric). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/**
 * Re-flows hard line breaks inside a paragraph (PDF lines, OCR lines) into spaces, keeping
 * breaks before list items ("•", "-", "1.", "a)") so bullets stay on their own lines.
 */
export function reflowLines(text: string): string {
  return text.replace(/([^\n])\n(?!\s*(?:[•▪◦\-*–]|\d{1,2}[.)]|[a-z][.)])\s)(?=\S)/g, "$1 ");
}
