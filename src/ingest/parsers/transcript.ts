import { normalizeText } from "../text";

/**
 * Pasted video transcript → readable paragraphs. Handles what YouTube's "Show transcript" panel
 * copies (a time on its own line or before the text) and .srt / .vtt caption files.
 */
const TIME = String.raw`(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?`;
const SPOKEN_TIME = /^(?:\d+\s+(?:hours?|minutes?|seconds?)(?:,\s*)?)+/i; // copied screen-reader labels
const WORDS_PER_PARAGRAPH = 80;

export function cleanTranscript(raw: string): string {
  const lines: string[] = [];
  for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
    let t = line.trim();
    if (/^(WEBVTT|NOTE\b|Kind:|Language:)/.test(t) || /^\d+$/.test(t) || new RegExp(`^${TIME}\\s*-->`).test(t)) continue;
    t = t.replace(new RegExp(`^[[(]?${TIME}[\\])]?\\s*`), "");
    t = t.replace(SPOKEN_TIME, "").replace(/<[^>]+>/g, "").replace(/\[(?:music|applause|laughter|musika)\]/gi, "").replace(/^>>\s*/, "").trim();
    if (t && t !== lines.at(-1)) lines.push(t); // auto-captions repeat lines while they scroll
  }
  const words = normalizeText(lines.join(" ")).split(/\s+/).filter(Boolean);
  const paragraphs: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    // End at a sentence when there is punctuation; auto-captions often have none.
    if ((cur.length >= WORDS_PER_PARAGRAPH && /[.!?]["')]?$/.test(w)) || cur.length >= WORDS_PER_PARAGRAPH * 2) {
      paragraphs.push(cur.join(" "));
      cur = [];
    }
  }
  if (cur.length) paragraphs.push(cur.join(" "));
  return paragraphs.join("\n\n");
}

/** The video id in any usual YouTube link, else null. */
export function youtubeId(url: URL): string | null {
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const id = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" ? (url.searchParams.get("v") ?? /^\/(?:shorts|live|embed)\/([^/]+)/.exec(url.pathname)?.[1]) : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
