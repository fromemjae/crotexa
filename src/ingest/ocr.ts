import { vendorUrl, loadScriptGlobal } from "./vendor";

/**
 * On-device OCR with Tesseract.js (plan §3 OCR fallback). The engine, WASM core and English
 * data (≈ 6 MB) are self-hosted and downloaded on first use, then cached by the browser
 * (traineddata in IndexedDB, code by the service worker).
 */
type TesseractWorker = {
  recognize: (image: unknown) => Promise<{ data: { text: string; confidence: number } }>;
  terminate: () => Promise<void>;
};
type TesseractGlobal = {
  createWorker: (lang: string, oem: number, opts: Record<string, unknown>) => Promise<TesseractWorker>;
};

let worker: Promise<TesseractWorker> | null = null;
let progressListener: ((fraction: number) => void) | null = null;

function getWorker(): Promise<TesseractWorker> {
  if (!worker) {
    worker = (async () => {
      const T = await loadScriptGlobal<TesseractGlobal>(vendorUrl("tesseract", "tesseract.min.js"), "Tesseract");
      return T.createWorker("eng", 1, {
        workerPath: vendorUrl("tesseract", "worker.min.js"),
        corePath: vendorUrl("tesseract", "core"),
        langPath: vendorUrl("tesseract", "lang"),
        gzip: true,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === "recognizing text") progressListener?.(m.progress);
        },
      });
    })().catch((e) => {
      worker = null;
      throw e;
    });
  }
  return worker;
}

export type OcrResult = { text: string; confidence: number; engine?: "vision" | "tesseract" };

/**
 * Optional first reader (plan §6: Gemini vision, then Tesseract). Set by the app for one file
 * when the student allows AI; returns null (or throws) to fall back to on-device OCR. Kept as a
 * hook so this module stays free of network and AI code.
 */
export type VisionReader = (image: Blob | HTMLCanvasElement) => Promise<OcrResult | null>;
let vision: { read: VisionReader; pagesLeft: number } | null = null;

export function setVisionReader(read: VisionReader | null, maxPages = 0): void {
  vision = read ? { read, pagesLeft: maxPages } : null;
}

export async function recognize(image: Blob | HTMLCanvasElement, onProgress?: (fraction: number) => void): Promise<OcrResult> {
  if (vision && vision.pagesLeft > 0) {
    vision.pagesLeft--;
    try {
      const r = await vision.read(image);
      if (r) {
        onProgress?.(1);
        return { ...r, engine: "vision" };
      }
    } catch {
      // fall through to Tesseract
    }
  }
  const w = await getWorker();
  progressListener = onProgress ?? null;
  try {
    const { data } = await w.recognize(image);
    return { text: data.text ?? "", confidence: data.confidence ?? 0, engine: "tesseract" };
  } finally {
    progressListener = null;
  }
}

/** Frees the OCR engine's memory (≈ 100 MB) once a file is done. */
export async function releaseOcr(): Promise<void> {
  if (!worker) return;
  const w = worker;
  worker = null;
  await (await w).terminate().catch(() => undefined);
}
