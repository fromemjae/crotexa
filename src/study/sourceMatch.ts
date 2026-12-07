/**
 * Finds a quote inside source text for "View in source" (plan §8.E), tolerant of the same
 * differences the citation check ignores (case, curly quotes, dashes, punctuation, spacing).
 * Returns [start, end) in the ORIGINAL text, or null.
 */
const fold = (c: string) =>
  c
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function normalizeWithMap(text: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  let lastSpace = true;
  for (let i = 0; i < text.length; i++) {
    const c = fold(text[i]!);
    if (/[\p{L}\p{N}]/u.test(c)) {
      norm += c;
      map.push(i);
      lastSpace = false;
    } else if (!lastSpace) {
      norm += " ";
      map.push(i);
      lastSpace = true;
    }
  }
  return { norm, map };
}

export function findQuote(text: string, quote: string | null | undefined): [number, number] | null {
  if (!quote?.trim()) return null;
  const direct = text.toLowerCase().indexOf(quote.trim().toLowerCase());
  if (direct !== -1) return [direct, direct + quote.trim().length];
  const t = normalizeWithMap(text);
  const q = normalizeWithMap(quote).norm.trim();
  if (q.length < 3) return null;
  const at = t.norm.indexOf(q);
  if (at === -1) return null;
  const end = at + q.length - 1;
  return [t.map[at]!, (t.map[end] ?? text.length - 1) + 1];
}
