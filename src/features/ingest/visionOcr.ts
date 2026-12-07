import { VISION_OCR } from "@/config/ai";
import type { OcrResult, VisionReader } from "@/ingest/ocr";
import type { OcrOutput } from "@/llm/schemas";

import { callAi } from "../generation/aiClient";

/** Downscales a photo or rendered page to a JPEG and returns its base64 data. */
async function toJpegBase64(image: Blob | HTMLCanvasElement): Promise<string> {
  const source: CanvasImageSource = image instanceof Blob ? await createImageBitmap(image) : image;
  const w = "width" in source ? Number(source.width) : 0;
  const h = "height" in source ? Number(source.height) : 0;
  if (!w || !h) throw new Error("empty image");
  const scale = Math.min(1, VISION_OCR.maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if ("close" in source && typeof source.close === "function") source.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", VISION_OCR.jpegQuality));
  canvas.width = canvas.height = 0; // free the bitmap promptly on iOS
  if (!blob) throw new Error("encode failed");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Reads a scanned page or photo with Gemini vision (relay or the student's own key). Returns
 * null when the model can't read it, so the caller falls back to Tesseract on the phone.
 */
export const visionReader: VisionReader = async (image): Promise<OcrResult | null> => {
  const data = await toJpegBase64(image);
  const { result } = await callAi<OcrOutput>({ step: "ocr", image: { mime_type: "image/jpeg", data } });
  const text = result.text.trim();
  if (!result.legible || text.length < VISION_OCR.minChars) return null;
  return { text, confidence: 95 };
};
