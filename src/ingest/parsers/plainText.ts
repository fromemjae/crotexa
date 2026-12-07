import type { Block } from "../types";

/**
 * Plain text / Markdown → blocks. `#` headings keep their level; short ALL-CAPS lines become
 * level-2 headings; blank lines separate paragraphs; list items stay on their own lines.
 */
export function textToBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "text", text: para.join("\n") });
    para = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const md = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (md) {
      flush();
      blocks.push({ kind: "heading", text: md[2]!, level: md[1]!.length });
    } else if (line && line.length <= 70 && /\p{Lu}/u.test(line) && line === line.toUpperCase() && line.split(/\s+/).length <= 8 && /^[\p{Lu}\d]/u.test(line)) {
      flush();
      blocks.push({ kind: "heading", text: line, level: 2 });
    } else if (!line) {
      flush();
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}
