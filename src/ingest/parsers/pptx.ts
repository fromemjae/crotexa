import { IngestError, type Block } from "../types";
import { slideOrder, slideXmlToBlocks } from "./pptxXml";

/**
 * PPTX → blocks: unzip with JSZip, read slides in presentation order, include speaker notes.
 * Any failure maps to "export as PDF" instructions (plan §4).
 */
export async function extractPptx(data: ArrayBuffer) {
  try {
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(data);
    const read = (p: string) => zip.file(p)?.async("string") ?? Promise.resolve(undefined);
    const [presentation, rels] = await Promise.all([read("ppt/presentation.xml"), read("ppt/_rels/presentation.xml.rels")]);
    let slides = presentation && rels ? slideOrder(presentation, rels) : [];
    if (!slides.length) {
      slides = Object.keys(zip.files)
        .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
        .sort((a, b) => Number(/(\d+)\.xml$/.exec(a)![1]) - Number(/(\d+)\.xml$/.exec(b)![1]));
    }
    if (!slides.length) throw new Error("No slides");

    const blocks: Block[] = [];
    for (const [i, path] of slides.entries()) {
      const xml = await read(path);
      if (!xml) continue;
      const relsXml = await read(path.replace("slides/", "slides/_rels/") + ".rels");
      const notesTarget = relsXml && /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(relsXml)?.[1];
      const notes = notesTarget ? await read(`ppt/notesSlides/${notesTarget}`) : undefined;
      blocks.push(...slideXmlToBlocks(xml, i + 1, notes));
    }
    return { blocks, pageCount: slides.length, usedOcr: false, ocrConfidence: null };
  } catch (e) {
    throw new IngestError("pptx_failed", e instanceof Error ? e.message : "PPTX failed");
  }
}
