/** Shared types for on-device extraction → cleaning → chunking (plan §6). */

export type SourceKind = "pdf" | "docx" | "pptx" | "txt" | "image";

/** A structural unit of a document: a heading (with level) or a body paragraph. */
export type Block = { kind: "heading"; text: string; level: number; page?: number } | { kind: "text"; text: string; page?: number };

export type Extracted = {
  kind: SourceKind;
  blocks: Block[];
  pageCount: number;
  /** True when some text came from OCR (slower path, shown to the student). */
  usedOcr: boolean;
  /** Mean OCR confidence 0–100, when OCR ran. */
  ocrConfidence: number | null;
};

export type Chunk = { heading: string | null; text: string; words: number; pages: number[] };

/** Typed ingest failures, each mapped to a plain-language message (plan §4). */
export type IngestErrorCode =
  | "unsupported"
  | "too_large"
  | "empty"
  | "pptx_failed"
  | "docx_failed"
  | "pdf_failed"
  | "ocr_poor"
  | "ocr_failed"
  | "encrypted";

export class IngestError extends Error {
  constructor(
    public readonly code: IngestErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "IngestError";
  }
}

export const INGEST_MESSAGES: Record<IngestErrorCode, { title: string; body: string }> = {
  unsupported: { title: "This file type isn't supported", body: "Use a PDF, Word (.docx), PowerPoint (.pptx), text file or a photo." },
  too_large: { title: "This file is too big", body: "Files up to 30 MB work. Try exporting fewer pages, or split the file." },
  empty: { title: "We couldn't find any text", body: "The file looks empty. If it's a scan, try a clearer photo of each page." },
  pptx_failed: {
    title: "We couldn't read these slides",
    body: "In PowerPoint or Keynote, choose File → Export → PDF, then add the PDF instead.",
  },
  docx_failed: { title: "We couldn't read this document", body: "Save it again as .docx or export it as PDF, then try again." },
  pdf_failed: { title: "We couldn't open this PDF", body: "It may be damaged. Try downloading it again or exporting a fresh copy." },
  ocr_poor: { title: "We couldn't read this", body: "Try better lighting: hold the phone flat over the page and avoid shadows." },
  ocr_failed: { title: "Reading the scan failed", body: "Check your connection the first time you scan (the text reader downloads once), then try again." },
  encrypted: { title: "This PDF is password-protected", body: "Open it, save a copy without a password, then add that copy." },
};
