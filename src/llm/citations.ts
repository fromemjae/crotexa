/**
 * Citation check (plan §5, §16): every card and question must quote its chunk. A quote passes
 * when, after normalisation (case, quotes, dashes, whitespace, punctuation), it appears inside
 * the chunk's text. Quotes shorter than 3 words or longer than 60 words don't count.
 */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‚‛`´]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function quoteIsInChunk(quote: string | null | undefined, chunkText: string): boolean {
  if (!quote) return false;
  const q = normalizeForMatch(quote);
  const words = q.split(" ").filter(Boolean).length;
  if (words < 3 || words > 60) return false;
  return normalizeForMatch(chunkText).includes(q);
}
