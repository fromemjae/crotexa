import { IngestError } from "../types";
import { loadScriptGlobal, vendorUrl } from "../vendor";
import { htmlToBlocks } from "./html";

type Mammoth = { convertToHtml: (input: { arrayBuffer: ArrayBuffer }) => Promise<{ value: string }> };

/** DOCX → blocks with mammoth.js (semantic HTML keeps Word's heading levels). */
export async function extractDocx(data: ArrayBuffer) {
  const mammoth = await loadScriptGlobal<Mammoth>(vendorUrl("mammoth", "mammoth.browser.min.js"), "mammoth");
  try {
    const { value } = await mammoth.convertToHtml({ arrayBuffer: data });
    return { blocks: htmlToBlocks(value), pageCount: 1, usedOcr: false, ocrConfidence: null };
  } catch (e) {
    throw new IngestError("docx_failed", e instanceof Error ? e.message : "DOCX failed");
  }
}
