import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";
import { reviewCard, type Grade } from "@/study/fsrs";
import { startOfLocalDay } from "@/study/time";

import { db, type CortexaDB } from "../local/db";
import { patchRow, putBatch, putRows } from "../local/mutations";
import { getCurrentUserId } from "../session";
import type { Flashcard, FlashcardReview, QuizAttempt, QuizAttemptAnswer, QuizMode } from "../types";

/**
 * Study writes (plan §8.D–E). A rating saves the card's new FSRS schedule and its append-only
 * review log in one transaction; quiz answers are append-only too, so they merge across
 * devices without conflicts (plan §11).
 */
export async function recordReview(cardId: string, grade: Grade, now = new Date(), database: CortexaDB = db): Promise<Flashcard> {
  const card = await database.flashcards.get(cardId);
  if (!card) throw new Error("This card no longer exists.");
  const { patch, elapsedDays } = await reviewCard(card, grade, now);
  const next: Flashcard = { ...card, ...patch, updated_at: nowIso() };
  const log: FlashcardReview = {
    id: newId(),
    user_id: card.user_id,
    flashcard_id: card.id,
    rating: grade,
    reviewed_at: now.toISOString(),
    elapsed_days: elapsedDays,
  };
  await putBatch(
    [
      { table: "flashcards", rows: [next] },
      { table: "flashcard_reviews", rows: [log] },
    ],
    database,
  );
  return next;
}

/** New cards first reviewed today (local day): counts toward the daily new-card allowance. */
export async function newCardsIntroducedToday(now = new Date(), database: CortexaDB = db): Promise<number> {
  const since = startOfLocalDay(now).toISOString();
  const logs = await database.flashcard_reviews.where("reviewed_at").aboveOrEqual(since).toArray();
  const firstToday = new Set<string>();
  const seenBefore = new Set(
    (await database.flashcard_reviews.where("flashcard_id").anyOf([...new Set(logs.map((l) => l.flashcard_id))]).toArray())
      .filter((l) => l.reviewed_at < since)
      .map((l) => l.flashcard_id),
  );
  for (const l of logs) if (!seenBefore.has(l.flashcard_id)) firstToday.add(l.flashcard_id);
  return firstToday.size;
}

export async function startAttempt(
  input: { subjectId: string; lessonId: string | null; mode: QuizMode; total: number },
  database: CortexaDB = db,
): Promise<QuizAttempt> {
  const now = nowIso();
  const attempt: QuizAttempt = {
    id: newId(),
    user_id: getCurrentUserId(),
    subject_id: input.subjectId,
    lesson_id: input.lessonId,
    mode: input.mode,
    score: 0,
    total_questions: input.total,
    started_at: now,
    completed_at: null,
    updated_at: now,
  };
  await putRows("quiz_attempts", [attempt], database);
  return attempt;
}

export type AnswerInput = { questionId: string; answer: string | null; correct: boolean; timeMs: number | null };

const answerRow = (attemptId: string, a: AnswerInput): QuizAttemptAnswer => ({
  id: newId(),
  user_id: getCurrentUserId(),
  attempt_id: attemptId,
  question_id: a.questionId,
  answer: a.answer ? a.answer.slice(0, 1000) : null,
  is_correct: a.correct,
  time_ms: a.timeMs === null ? null : Math.max(0, Math.round(a.timeMs)),
  created_at: nowIso(),
});

/** Instant mode: each answer is saved as it is checked. */
export function recordAnswer(attemptId: string, a: AnswerInput, database: CortexaDB = db) {
  return putRows("quiz_attempt_answers", [answerRow(attemptId, a)], database);
}

/** Finishes an attempt; exam mode passes all its answers here (saved together). */
export async function finishAttempt(attemptId: string, answers: AnswerInput[] = [], database: CortexaDB = db): Promise<QuizAttempt | null> {
  if (answers.length) await putRows("quiz_attempt_answers", answers.map((a) => answerRow(attemptId, a)), database);
  const all = await database.quiz_attempt_answers.where("attempt_id").equals(attemptId).toArray();
  return patchRow<QuizAttempt>("quiz_attempts", attemptId, { score: all.filter((a) => a.is_correct).length, completed_at: nowIso() }, database);
}
