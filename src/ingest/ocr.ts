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

export type OcrResult = { text: string; confidence: number };

export async function recognize(image: Blob | HTMLCanvasElement, onProgress?: (fraction: number) => void): Promise<OcrResult> {
  const w = await getWorker();
  progressListener = onProgress ?? null;
  try {
    const { data } = await w.recognize(image);
    return { text: data.text ?? "", confidence: data.confidence ?? 0 };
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
