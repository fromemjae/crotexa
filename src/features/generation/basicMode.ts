import { db } from "@/data/local/db";
import { patchRow } from "@/data/local/mutations";
import type { Lesson } from "@/data/types";
import { buildBasicLesson } from "@/noai/basic";

import { lessonChunks, saveItems, saveReviewer } from "./saveResults";

/**
 * No-AI mode (plan §7) for one lesson: builds a Basic reviewer, cloze cards and fill-in-the-blank
 * questions on the phone. Never overwrites AI output or the student's own edits: it only runs
 * when the lesson has no reviewer yet. Returns whether anything was made.
 */
export async function buildBasicContent(lessonId: string, message?: string | null): Promise<boolean> {
  const lesson = await db.lessons.get(lessonId);
  if (!lesson) return false;
  if (await db.reviewers.where("lesson_id").equals(lessonId).first()) return false;
  const { prompt, byShortId } = await lessonChunks(lessonId);
  if (!prompt.length) return false;
  const basic = buildBasicLesson(lesson.title, prompt);
  await saveReviewer(lesson, { reviewer_markdown: basic.reviewer_markdown, key_terms: basic.key_terms, concept_map: [], subtopics: basic.subtopics });
  await saveItems(lesson, { flashcards: basic.flashcards, questions: basic.questions }, byShortId);
  const patch: Partial<Lesson> = { generation_mode: "no_ai" };
  if (lesson.status !== "queued" && lesson.status !== "processing") Object.assign(patch, { status: "basic" });
  if (message !== undefined) patch.error_message = message;
  await patchRow<Lesson>("lessons", lessonId, patch);
  return true;
}

export const BASIC_MESSAGE = {
  noAi: "Made on your phone without AI. You can upgrade this lesson later.",
  signedOut: "Made on your phone without AI. Sign in, or add your own free Gemini key, to upgrade it.",
  failed: "AI couldn't make this lesson, so Cortexa made a basic version on your phone. Try upgrading later.",
} as const;
