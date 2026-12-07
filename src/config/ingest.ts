/**
 * File-ingest limits and tuning (plan §6, §16). Change numbers here, never in parser code.
 */
export const INGEST = {
  /** Largest file the phone will try to read. */
  maxFileBytes: 30 * 1024 * 1024,
  /** Per-source caps (plan §6). Longer files are offered as several lessons. */
  maxPagesPerSource: 50,
  /** Hard stop for one file (it would become more than 6 lessons). */
  maxPagesPerFile: 300,
  maxWordsPerSource: 15_000,
  /** Heading-based chunking targets, in words. */
  chunk: { targetWords: 450, maxWords: 900, minWords: 60 },
  /** Hard cap matching the source_chunks.text CHECK in the database. */
  maxChunkChars: 20_000,
  /** A PDF page with fewer characters than this is treated as scanned (needs OCR). */
  scannedPageMinChars: 25,
  /** Tesseract mean confidence below this means "we couldn't read this". */
  ocrMinConfidence: 55,
  /** A line that repeats on at least this share of pages is a header/footer. */
  repeatedLineShare: 0.5,
  /** Render scale for OCR of scanned PDF pages (2 ≈ 144 dpi). */
  ocrRenderScale: 2,
} as const;

export const ACCEPTED_TYPES = {
  pdf: ["application/pdf"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  txt: ["text/plain", "text/markdown"],
  image: ["image/png", "image/jpeg", "image/webp", "image/heic", "image/heif"],
} as const;

export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".pptx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".webp", ".heic"];
