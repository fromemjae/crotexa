import { BASIC_MESSAGE, buildBasicContent } from "@/features/generation/basicMode";
import { LIMITS } from "@/config/app";
import { db } from "@/data/local/db";
import { patchRow, putRows } from "@/data/local/mutations";
import { supabase } from "@/data/remote/supabase";
import { cleanTitle } from "@/data/repos/subjects";
import { getCurrentUserId } from "@/data/session";
import { LOCAL_USER_ID, type Lesson, type Source, type SourceChunk } from "@/data/types";
import { chunkBlocks, splitIntoParts, type SourcePart } from "@/ingest/chunk";
import { extractFile, type ExtractProgress, type PickedFile } from "@/ingest/extract";
import { setVisionReader } from "@/ingest/ocr";
import { VISION_OCR } from "@/config/ai";

import { telemetry } from "../shell/telemetry";

import { visionReader } from "./visionOcr";
import { sha256Hex } from "@/ingest/hash";
import type { Block, SourceKind } from "@/ingest/types";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

/**
 * Upload pipeline on the phone (plan §6): extract → clean → chunk by headings → hash → split
 * into lesson-sized parts → save chunks. The original file is dropped unless the student
 * opts in to keeping it (plan §2.2).
 */
export type PreparedFile = {
  name: string;
  mime: string;
  kind: SourceKind;
  hash: string;
  pageCount: number;
  usedOcr: boolean;
  totalWords: number;
  parts: SourcePart[];
  /** Held in memory only until saved; never written to IndexedDB. */
  blob: Blob | null;
  /** The article or video a lesson came from. */
  sourceUrl: string | null;
};

export const titleFromFileName = (name: string) =>
  cleanTitle(name.replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " "), LIMITS.lessonTitleMax) || "Untitled lesson";

/** `visionOcr`: read photos and scanned pages with Gemini first (Tesseract stays the fallback). */
export async function prepareFile(file: PickedFile, onProgress: (p: ExtractProgress) => void, opts: { visionOcr?: boolean } = {}): Promise<PreparedFile> {
  setVisionReader(opts.visionOcr ? visionReader : null, VISION_OCR.maxPagesPerFile);
  let extracted;
  try {
    extracted = await extractFile(file, onProgress);
  } finally {
    setVisionReader(null);
  }
  onProgress({ label: "Organising by headings", fraction: 1 });
  const [hash, chunks] = await Promise.all([sha256Hex(extracted.bytes), Promise.resolve(chunkBlocks(extracted.blocks))]);
  const parts = splitIntoParts(chunks, extracted.pageCount);
  return {
    name: file.name,
    mime: file.type,
    kind: extracted.kind,
    hash,
    pageCount: extracted.pageCount,
    usedOcr: extracted.usedOcr,
    totalWords: parts.reduce((n, p) => n + p.words, 0),
    parts,
    blob: file.blob ?? null,
    sourceUrl: null,
  };
}

/** Same steps for text that didn't come from a file (an article, a transcript, a paste). */
export async function prepareBlocks(blocks: Block[], from: { name: string; kind: "web" | "youtube" | "txt"; sourceUrl: string | null }): Promise<PreparedFile> {
  const parts = splitIntoParts(chunkBlocks(blocks), 1);
  return {
    name: from.name,
    mime: "text/plain",
    kind: from.kind,
    hash: await sha256Hex(new TextEncoder().encode(blocks.map((b) => b.text).join("\n")).buffer as ArrayBuffer),
    pageCount: 1,
    usedOcr: false,
    totalWords: parts.reduce((n, p) => n + p.words, 0),
    parts,
    blob: null,
    sourceUrl: from.sourceUrl,
  };
}

/** Same file already in this subject? (plan §6: duplicates reuse existing results.) */
export async function findDuplicateLesson(subjectId: string, hash: string): Promise<Lesson | null> {
  const sources = await db.sources.where("file_hash").equals(hash).toArray();
  for (const s of sources) {
    const lesson = await db.lessons.get(s.lesson_id);
    if (lesson?.subject_id === subjectId) return lesson;
  }
  return null;
}

async function uploadOriginal(blob: Blob, sourceId: string, name: string): Promise<string | null> {
  const user = getCurrentUserId();
  if (!supabase || user === LOCAL_USER_ID) return null;
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "bin").toLowerCase();
  const path = `${user}/${sourceId}.${ext}`;
  const { error } = await supabase.storage.from("originals").upload(path, blob, { upsert: true, contentType: blob.type || undefined });
  return error ? null : path;
}

/**
 * Saves each part as a lesson (one part → one lesson). Returns the new lesson ids in order.
 * `status` is "queued" when AI generation follows, "basic" otherwise.
 */
export async function saveAsLessons(
  subjectId: string,
  file: PreparedFile,
  title: string,
  opts: { status: "queued" | "basic"; keepOriginal: boolean },
): Promise<string[]> {
  const user_id = getCurrentUserId();
  const ids: string[] = [];
  const many = file.parts.length > 1;
  for (const [i, part] of file.parts.entries()) {
    const at = nowIso();
    const lesson: Lesson = {
      id: newId(),
      user_id,
      subject_id: subjectId,
      title: cleanTitle(many ? `${title} (part ${i + 1} of ${file.parts.length})` : title, LIMITS.lessonTitleMax),
      status: opts.status,
      error_message: opts.status === "basic" ? BASIC_MESSAGE.noAi : null,
      generation_mode: opts.status === "basic" ? "no_ai" : null,
      created_at: at,
      updated_at: at,
    };
    const source: Source = {
      id: newId(),
      user_id,
      lesson_id: lesson.id,
      source_type: file.kind,
      file_hash: file.hash,
      storage_path: null,
      page_count: Math.max(1, Math.min(part.pageCount, 50)),
      word_count: part.words,
      ...(file.sourceUrl ? { source_url: file.sourceUrl } : {}),
      created_at: at,
      updated_at: at,
    };
    const chunks: SourceChunk[] = part.chunks.map((c, n) => ({
      id: newId(),
      user_id,
      source_id: source.id,
      chunk_index: n,
      heading: c.heading,
      text: c.text,
      created_at: at,
      updated_at: at,
    }));
    await putRows("lessons", [lesson]);
    await putRows("sources", [source]);
    await putRows("source_chunks", chunks);
    if (opts.keepOriginal && file.blob && i === 0) {
      const path = await uploadOriginal(file.blob, source.id, file.name);
      if (path) await patchRow<Source>("sources", source.id, { storage_path: path });
    }
    ids.push(lesson.id);
    if (opts.status === "basic") await buildBasicContent(lesson.id); // no-AI mode, on the phone
  }
  await patchRow("subjects", subjectId, {});
  void telemetry.track("lesson_added", { kind: file.kind, parts: file.parts.length, mode: opts.status === "basic" ? "basic" : "ai", ocr: file.usedOcr });
  return ids;
}
