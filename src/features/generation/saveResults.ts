import { db } from "@/data/local/db";
import { deleteRowCascade, patchRow, putRows } from "@/data/local/mutations";
import { getCurrentUserId } from "@/data/session";
import type { Flashcard, Lesson, Question, Reviewer, SourceChunk } from "@/data/types";
import type { PromptChunk } from "@/llm/prompts";
import type { Call1Output, FlashcardItem, QuestionItem } from "@/llm/schemas";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

/** Saving generated lesson content locally (AI, BYOK or Basic): it syncs like any other edit. */

/** The lesson's chunks in reading order, with short ids c1…cN for the prompt. */
export async function lessonChunks(lessonId: string): Promise<{ prompt: PromptChunk[]; byShortId: Map<string, SourceChunk> }> {
  const sources = (await db.sources.where("lesson_id").equals(lessonId).toArray()).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const rows: SourceChunk[] = [];
  for (const s of sources) {
    rows.push(...(await db.source_chunks.where("source_id").equals(s.id).toArray()).sort((a, b) => a.chunk_index - b.chunk_index));
  }
  const byShortId = new Map<string, SourceChunk>();
  const prompt = rows.map((c, i) => {
    const id = `c${i + 1}`;
    byShortId.set(id, c);
    return { id, heading: c.heading, text: c.text };
  });
  return { prompt, byShortId };
}


export async function saveReviewer(lesson: Lesson, out: Call1Output) {
  const existing = await db.reviewers.where("lesson_id").equals(lesson.id).first();
  const fields = { summary_markdown: out.reviewer_markdown, key_terms_json: out.key_terms, edited: false };
  if (existing) await patchRow<Reviewer>("reviewers", existing.id, fields);
  else {
    const now = nowIso();
    await putRows<Reviewer>("reviewers", [{ id: newId(), user_id: getCurrentUserId(), lesson_id: lesson.id, ...fields, created_at: now, updated_at: now }]);
  }
}

export async function saveItems(lesson: Lesson, items: { flashcards: FlashcardItem[]; questions: QuestionItem[] }, byShortId: Map<string, SourceChunk>) {
  // Replace earlier generated items, keep the student's own edits.
  const [oldCards, oldQuestions] = await Promise.all([
    db.flashcards.where("lesson_id").equals(lesson.id).toArray(),
    db.questions.where("lesson_id").equals(lesson.id).toArray(),
  ]);
  for (const c of oldCards.filter((c) => !c.edited)) await deleteRowCascade("flashcards", c.id);
  for (const q of oldQuestions.filter((q) => !q.edited)) await deleteRowCascade("questions", q.id);

  const user_id = getCurrentUserId();
  const now = nowIso();
  const cards: Flashcard[] = items.flashcards.map((f) => ({
    id: newId(), user_id, lesson_id: lesson.id, source_chunk_id: byShortId.get(f.chunk_id)?.id ?? null,
    front_text: f.front, back_text: f.back, fsrs_state: 0, stability: 0, difficulty: 0, due_at: now, reps: 0, lapses: 0,
    last_reviewed_at: null, edited: false, flagged: false, created_at: now, updated_at: now,
  }));
  const questions: Question[] = items.questions.map((q) => ({
    id: newId(), user_id, lesson_id: lesson.id, source_chunk_id: byShortId.get(q.chunk_id)?.id ?? null, subtopic: q.subtopic,
    question_type: q.type, prompt: q.prompt, options_json: q.options, correct_answer: q.answer, explanation: q.explanation,
    source_quote: q.source_quote, edited: false, flagged: false, created_at: now, updated_at: now,
  }));
  await putRows("flashcards", cards);
  await putRows("questions", questions);
}
