import { decodeEntities } from "../text";
import type { Block } from "../types";

const stripTags = (s: string) => decodeEntities(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();

/**
 * Mammoth's semantic HTML → blocks. Headings keep their level; list items and table cells
 * become their own paragraphs; a paragraph that is entirely bold and short is treated as a
 * heading (common in Word files written without heading styles).
 */
export function htmlToBlocks(html: string): Block[] {
  const blocks: Block[] = [];
  const re = /<(h[1-6]|p|li|td|th)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1]!.toLowerCase();
    const inner = m[2]!;
    const text = stripTags(inner);
    if (!text) continue;
    if (tag[0] === "h") {
      blocks.push({ kind: "heading", text, level: Number(tag[1]) });
    } else if (tag === "p" && /^\s*<(strong|b)>[\s\S]*<\/\1>\s*$/i.test(inner) && text.split(/\s+/).length <= 10 && !/[.;,]$/.test(text)) {
      blocks.push({ kind: "heading", text, level: 3 });
    } else {
      blocks.push({ kind: "text", text: tag === "li" ? `• ${text}` : text });
    }
  }
  return blocks;
}
