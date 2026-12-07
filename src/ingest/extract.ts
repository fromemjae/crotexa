import { ACCEPTED_TYPES, INGEST } from "@/config/ingest";

import { recognize, releaseOcr } from "./ocr";
import { extractDocx } from "./parsers/docx";
import { extractPdf } from "./parsers/pdf";
import { textToBlocks } from "./parsers/plainText";
import { extractPptx } from "./parsers/pptx";
import { countWords } from "./text";
import { IngestError, type Extracted, type SourceKind } from "./types";

export type PickedFile = { name: string; type: string; size: number; arrayBuffer: () => Promise<ArrayBuffer>; blob?: Blob };
export type ExtractProgress = { label: string; fraction: number };

export function detectKind(name: string, mime: string): SourceKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  for (const [kind, mimes] of Object.entries(ACCEPTED_TYPES)) if ((mimes as readonly string[]).includes(mime)) return kind as SourceKind;
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  if (ext === "txt" || ext === "md") return "txt";
  if (["png", "jpg", "jpeg", "webp", "heic", "heif"].includes(ext)) return "image";
  return null;
}

/**
 * Reads any supported file entirely on the phone (plan §2.2): no file bytes leave the device.
 * Returns structural blocks plus the raw bytes (for hashing / optional original upload).
 */
export async function extractFile(
  file: PickedFile,
  onProgress: (p: ExtractProgress) => void,
): Promise<Extracted & { bytes: ArrayBuffer }> {
  const kind = detectKind(file.name, file.type);
  if (!kind) throw new IngestError("unsupported", file.type || file.name);
  if (file.size > INGEST.maxFileBytes) throw new IngestError("too_large", `${file.size} bytes`);
  const bytes = await file.arrayBuffer();
  onProgress({ label: "Reading file", fraction: 0.05 });

  let result: Omit<Extracted, "kind">;
  try {
    switch (kind) {
      case "pdf":
        result = await extractPdf(bytes, (done, total, ocr) =>
          onProgress({ label: ocr ? `Reading scanned page ${Math.ceil(done + 0.001)} of ${total}` : `Reading page ${done} of ${total}`, fraction: done / total }),
        );
        break;
      case "docx":
        result = await extractDocx(bytes);
        break;
      case "pptx":
        result = await extractPptx(bytes);
        break;
      case "txt":
        result = { blocks: textToBlocks(new TextDecoder().decode(bytes)), pageCount: 1, usedOcr: false, ocrConfidence: null };
        break;
      case "image": {
        onProgress({ label: "Reading the photo (first time downloads the text reader)", fraction: 0.1 });
        let ocr;
        try {
          ocr = await recognize(file.blob ?? new Blob([bytes], { type: file.type }), (f) => onProgress({ label: "Reading the photo", fraction: f }));
        } catch (e) {
          throw new IngestError("ocr_failed", e instanceof Error ? e.message : "OCR failed");
        }
        result = { blocks: textToBlocks(ocr.text).map((b) => ({ ...b, page: 1 })), pageCount: 1, usedOcr: true, ocrConfidence: ocr.confidence };
        break;
      }
    }
  } finally {
    void releaseOcr();
  }

  const words = result.blocks.reduce((s, b) => s + countWords(b.text), 0);
  if (result.usedOcr && result.ocrConfidence !== null && result.ocrConfidence < INGEST.ocrMinConfidence && words < 400) {
    throw new IngestError("ocr_poor", `confidence ${Math.round(result.ocrConfidence)}`);
  }
  if (words < 15) throw new IngestError(result.usedOcr ? "ocr_poor" : "empty", `${words} words`);
  onProgress({ label: "Done reading", fraction: 1 });
  return { kind, ...result, bytes };
}
