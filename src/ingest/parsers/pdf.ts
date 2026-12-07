import { INGEST } from "@/config/ingest";

import { recognize } from "../ocr";
import { IngestError, type Block } from "../types";
import { loadModuleGlobal, vendorUrl } from "../vendor";
import { textToBlocks } from "./plainText";
import { pagesToBlocks, type PdfItem } from "./pdfLayout";

/* Minimal typings for the pdf.js surface we use (the library is loaded at runtime). */
type TextItem = { str: string; transform: number[]; height: number; fontName: string };
type PdfPage = {
  getTextContent: () => Promise<{ items: (TextItem | { type: string })[]; styles: Record<string, { fontFamily?: string }> }>;
  getViewport: (o: { scale: number }) => { width: number; height: number };
  render: (o: Record<string, unknown>) => { promise: Promise<void> };
  cleanup: () => void;
};
type PdfDoc = { numPages: number; getPage: (n: number) => Promise<PdfPage> };
/** pdf.js ≥ 5 frees a document through its loading task (PDFDocumentProxy.destroy is gone). */
type LoadingTask = { promise: Promise<PdfDoc>; destroy: () => Promise<void> };
type PdfJs = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (o: Record<string, unknown>) => LoadingTask;
};

async function loadPdfjs(): Promise<PdfJs> {
  const pdfjs = await loadModuleGlobal<PdfJs>(vendorUrl("pdfjs", "loader.mjs"), "__cortexaPdfjs");
  pdfjs.GlobalWorkerOptions.workerSrc = vendorUrl("pdfjs", "pdf.worker.min.mjs");
  return pdfjs;
}

async function ocrPage(page: PdfPage, onProgress: (f: number) => void): Promise<{ text: string; confidence: number }> {
  const viewport = page.getViewport({ scale: INGEST.ocrRenderScale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new IngestError("ocr_failed", "Canvas unavailable");
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  try {
    return await recognize(canvas, onProgress);
  } finally {
    canvas.width = canvas.height = 0; // release the bitmap promptly on iOS
  }
}

export type PdfProgress = (done: number, total: number, ocr: boolean) => void;

/**
 * PDF → blocks with pdf.js. Text-layer pages use layout analysis; pages with (almost) no text
 * are rendered and OCR'd on the phone (scanned handouts).
 */
export async function extractPdf(data: ArrayBuffer, onProgress: PdfProgress) {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, disableFontFace: true });
  let doc: PdfDoc;
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy().catch(() => undefined);
    const name = (e as { name?: string }).name;
    if (name === "PasswordException") throw new IngestError("encrypted", "Password-protected PDF");
    throw new IngestError("pdf_failed", e instanceof Error ? e.message : "PDF failed");
  }
  if (doc.numPages > INGEST.maxPagesPerFile) {
    await task.destroy();
    throw new IngestError("too_large", `${doc.numPages} pages`);
  }

  const textPages: PdfItem[][] = [];
  const ocrBlocks: Block[] = [];
  const confidences: number[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items: PdfItem[] = [];
      for (const raw of content.items) {
        if (!("str" in raw)) continue;
        const [, , c = 0, d = 0, e = 0, f = 0] = raw.transform;
        const family = content.styles[raw.fontName]?.fontFamily ?? raw.fontName;
        items.push({ str: raw.str, x: e, y: f, size: raw.height || Math.hypot(c, d), bold: /bold|black|heavy|semibold/i.test(family) });
      }
      const chars = items.reduce((s, i) => s + i.str.trim().length, 0);
      if (chars < INGEST.scannedPageMinChars) {
        textPages.push([]);
        onProgress(n - 1, doc.numPages, true);
        const { text, confidence } = await ocrPage(page, (f) => onProgress(n - 1 + f, doc.numPages, true));
        if (text.trim()) {
          confidences.push(confidence);
          ocrBlocks.push(...textToBlocks(text).map((b) => ({ ...b, page: n })));
        }
      } else {
        textPages.push(items);
      }
      page.cleanup();
      onProgress(n, doc.numPages, false);
    }
  } finally {
    await task.destroy();
  }

  const blocks = [...pagesToBlocks(textPages), ...ocrBlocks].sort((a, b) => (a.page ?? 0) - (b.page ?? 0));
  const ocrConfidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : null;
  return { blocks, pageCount: doc.numPages, usedOcr: confidences.length > 0, ocrConfidence };
}
