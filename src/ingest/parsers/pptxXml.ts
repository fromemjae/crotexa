import { decodeEntities } from "../text";
import type { Block } from "../types";

/** Text of every <a:p> paragraph inside an XML fragment (runs joined, <a:br/> → space). */
function paragraphs(xml: string): string[] {
  const out: string[] = [];
  for (const p of xml.match(/<a:p\b[\s\S]*?<\/a:p>/g) ?? []) {
    const text = (p.replace(/<a:br\s*\/>/g, "<a:t> </a:t>").match(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g) ?? [])
      .map((t) => decodeEntities(t.replace(/<[^>]+>/g, "")))
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (text) out.push(text);
  }
  return out;
}

/**
 * One slide's XML → blocks: the title placeholder becomes a level-2 heading (or "Slide N"),
 * every other text shape (bodies, text boxes, tables) becomes bullet paragraphs, in order.
 */
export function slideXmlToBlocks(xml: string, slideNumber: number, notesXml?: string): Block[] {
  let title: string | null = null;
  const body: string[] = [];
  for (const shape of xml.match(/<p:(sp|graphicFrame)\b[\s\S]*?<\/p:\1>/g) ?? []) {
    const isTitle = /<p:ph\b[^>]*type="(title|ctrTitle)"/.test(shape);
    const paras = paragraphs(shape);
    if (!paras.length) continue;
    if (isTitle && !title) title = paras.join(" ");
    else body.push(...paras);
  }
  const blocks: Block[] = [{ kind: "heading", text: title ?? `Slide ${slideNumber}`, level: 2, page: slideNumber }];
  for (const b of body) blocks.push({ kind: "text", text: b, page: slideNumber });
  if (notesXml) {
    // Speaker notes: skip the slide-image and slide-number placeholders.
    const notes = (notesXml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) ?? [])
      .filter((s) => /<p:ph\b[^>]*type="body"/.test(s))
      .flatMap(paragraphs);
    if (notes.length) blocks.push({ kind: "text", text: `Notes: ${notes.join(" ")}`, page: slideNumber });
  }
  return blocks;
}

/** Slide file paths in presentation order (sldIdLst + relationships), e.g. "ppt/slides/slide3.xml". */
export function slideOrder(presentationXml: string, relsXml: string): string[] {
  const rels = new Map<string, string>();
  for (const r of relsXml.match(/<Relationship\b[^>]*>/g) ?? []) {
    const id = /Id="([^"]+)"/.exec(r)?.[1];
    const target = /Target="([^"]+)"/.exec(r)?.[1];
    if (id && target && /slides\/slide\d+\.xml$/.test(target)) rels.set(id, `ppt/${target.replace(/^\/?ppt\//, "").replace(/^\.\.\//, "")}`);
  }
  const ids = [...presentationXml.matchAll(/<p:sldId\b[^>]*r:id="([^"]+)"/g)].map((m) => m[1]!);
  return ids.map((id) => rels.get(id)).filter((p): p is string => Boolean(p));
}
