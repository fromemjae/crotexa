import { db } from "@/data/local/db";
import { patchRow, putRows } from "@/data/local/mutations";
import { getCurrentUserId } from "@/data/session";
import type { Flag, FlagItemType, Flashcard, Question, Reviewer } from "@/data/types";
import type { FlashcardItem, QuestionItem } from "@/llm/schemas";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

import { loadGenerationSettings } from "../generation/generate";
import { callRelay } from "../generation/relayClient";

/**
 * Edit, flag and regenerate (plan §8.C). Edits mark items `edited` (kept when a lesson is
 * regenerated) and clear `flagged`; flags hide an item from quizzes until it's fixed.
 */

export const FLAG_REASONS = ["The answer is wrong", "It isn't in my material", "It's confusing or unclear", "It's a duplicate"] as const;

export async function flagItem(itemType: FlagItemType, itemId: string, reason: string | null) {
  const now = nowIso();
  await putRows<Flag>("flags", [{ id: newId(), user_id: getCurrentUserId(), item_type: itemType, item_id: itemId, reason, created_at: now, updated_at: now }]);
  if (itemType === "flashcard") await patchRow<Flashcard>("flashcards", itemId, { flagged: true });
  if (itemType === "question") await patchRow<Question>("questions", itemId, { flagged: true });
}

export function unflagItem(itemType: "flashcard" | "question", itemId: string) {
  return itemType === "flashcard"
    ? patchRow<Flashcard>("flashcards", itemId, { flagged: false })
    : patchRow<Question>("questions", itemId, { flagged: false });
}

export function editFlashcard(id: string, front: string, back: string) {
  return patchRow<Flashcard>("flashcards", id, { front_text: front.trim(), back_text: back.trim(), edited: true, flagged: false });
}

export async function addFlashcard(lessonId: string, front: string, back: string) {
  const now = nowIso();
  const card: Flashcard = {
    id: newId(), user_id: getCurrentUserId(), lesson_id: lessonId, source_chunk_id: null, front_text: front.trim(), back_text: back.trim(),
    fsrs_state: 0, stability: 0, difficulty: 0, due_at: now, reps: 0, lapses: 0, last_reviewed_at: null, edited: true, flagged: false,
    created_at: now, updated_at: now,
  };
  await putRows("flashcards", [card]);
  return card;
}

export type QuestionEdit = Pick<Question, "prompt" | "options_json" | "correct_answer" | "explanation">;

export function editQuestion(id: string, edit: QuestionEdit) {
  return patchRow<Question>("questions", id, { ...edit, edited: true, flagged: false });
}

export function editReviewer(id: string, markdown: string) {
  return patchRow<Reviewer>("reviewers", id, { summary_markdown: markdown, edited: true });
}

/** One small AI call rewrites the item from its source chunk (plan §8.C). */
export async function regenerateItem(itemType: "flashcard" | "question", id: string, reason: string | null) {
  const item = itemType === "flashcard" ? await db.flashcards.get(id) : await db.questions.get(id);
  if (!item) throw new Error("This item no longer exists.");
  const chunk = item.source_chunk_id ? await db.source_chunks.get(item.source_chunk_id) : undefined;
  if (!chunk) throw new Error("This item has no source passage to regenerate from. Edit it instead.");
  const s = await loadGenerationSettings();
  const current =
    itemType === "flashcard"
      ? `Front: ${(item as Flashcard).front_text}\nBack: ${(item as Flashcard).back_text}`
      : `${(item as Question).prompt}\nOptions: ${(item as Question).options_json.join(" | ")}\nAnswer: ${(item as Question).correct_answer}`;
  const { result } = await callRelay<{ item: FlashcardItem | QuestionItem }>({
    step: "regenerate_item",
    lesson_id: item.lesson_id,
    item_type: itemType,
    chunk: { id: "c1", heading: chunk.heading, text: chunk.text },
    current,
    reason,
    subtopic: itemType === "question" ? (item as Question).subtopic : null,
    settings: { language: s.language, difficulty: s.difficulty },
  });
  if (itemType === "flashcard") {
    const f = result.item as FlashcardItem;
    return patchRow<Flashcard>("flashcards", id, { front_text: f.front, back_text: f.back, edited: false, flagged: false });
  }
  const q = result.item as QuestionItem;
  return patchRow<Question>("questions", id, {
    question_type: q.type, prompt: q.prompt, options_json: q.options, correct_answer: q.answer, explanation: q.explanation,
    source_quote: q.source_quote, subtopic: q.subtopic, edited: false, flagged: false,
  });
}
