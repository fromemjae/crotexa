import { z } from "zod";

import { LIMITS } from "@/config/app";
import { newId } from "@/lib/id";
import { nowIso } from "@/lib/time";

import { db, getMeta, setMeta, type CortexaDB } from "../local/db";
import { putBatch } from "../local/mutations";
import { getCurrentUserId } from "../session";
import type { Flashcard, Lesson, Question, Reviewer, Subject } from "../types";
import { cleanTitle } from "./subjects";

/**
 * What a shared deck contains (plan §14 Post-MVP): the reviewer, cards and questions of one
 * lesson. Left out on purpose: the source text (someone's lecture file), review history, answers,
 * flags and anything about the owner. A deck written by a stranger is untrusted, so it is checked
 * against the database limits when it is opened; Markdown is sanitised where it is shown.
 */
const str = (max: number, min = 0) => z.string().min(min).max(max);
export const DeckSchema = z.object({
  v: z.literal(1),
  reviewer: z.object({ markdown: str(100_000), terms: z.array(z.object({ term: str(500), definition: str(4000) })).max(500) }).nullable(),
  cards: z.array(z.object({ front: str(2000, 1), back: str(4000, 1) })).max(500),
  questions: z
    .array(
      z.object({
        type: z.enum(["mcq", "tf", "identification"]), prompt: str(2000, 1), options: z.array(str(1000)).max(20), answer: str(1000, 1),
        explanation: str(4000).nullable(), subtopic: str(160).nullable(), quote: str(1000).nullable(),
      }),
    )
    .max(500),
});
export type Deck = z.infer<typeof DeckSchema>;

export async function buildDeck(lessonId: string, database: CortexaDB = db): Promise<Deck> {
  const [reviewer, cards, questions] = await Promise.all([
    database.reviewers.where("lesson_id").equals(lessonId).first(),
    database.flashcards.where("lesson_id").equals(lessonId).sortBy("created_at"),
    database.questions.where("lesson_id").equals(lessonId).sortBy("created_at"),
  ]);
  return {
    v: 1,
    reviewer: reviewer ? { markdown: reviewer.summary_markdown, terms: reviewer.key_terms_json.map(({ term, definition }) => ({ term, definition })) } : null,
    cards: cards.filter((c) => !c.flagged).map((c) => ({ front: c.front_text, back: c.back_text })),
    questions: questions
      .filter((q) => !q.flagged)
      .map((q) => ({ type: q.question_type, prompt: q.prompt, options: q.options_json, answer: q.correct_answer, explanation: q.explanation, subtopic: q.subtopic, quote: q.source_quote })),
  };
}

const addedKey = (deckId: string) => `shared.${deckId}`;

/** The lesson this deck was already saved as, if it still exists. */
export async function addedLesson(deckId: string, database: CortexaDB = db): Promise<Lesson | null> {
  const id = await getMeta<string | null>(addedKey(deckId), null, database);
  return id ? ((await database.lessons.get(id)) ?? null) : null;
}

/** Copies a deck into the library as a new lesson with a fresh review schedule. */
export async function addDeck(deckId: string, title: string, deck: Deck, target: { subjectId: string } | { newSubject: string; color: string }, database: CortexaDB = db): Promise<string> {
  const user_id = getCurrentUserId();
  const now = nowIso();
  const stamps = { user_id, created_at: now, updated_at: now };
  const subject: Subject | null = "newSubject" in target ? { id: newId(), ...stamps, title: cleanTitle(target.newSubject, LIMITS.subjectTitleMax), color_hex: target.color, icon: null } : null;
  const lesson: Lesson = {
    id: newId(), ...stamps, subject_id: subject?.id ?? (target as { subjectId: string }).subjectId, title: cleanTitle(title, LIMITS.lessonTitleMax),
    status: "ready", error_message: null, generation_mode: null,
  };
  const inLesson = { ...stamps, lesson_id: lesson.id, edited: false };
  const reviewers: Reviewer[] = deck.reviewer ? [{ id: newId(), ...inLesson, summary_markdown: deck.reviewer.markdown, key_terms_json: deck.reviewer.terms }] : [];
  const cards: Flashcard[] = deck.cards.map((c) => ({
    id: newId(), ...inLesson, source_chunk_id: null, front_text: c.front, back_text: c.back, fsrs_state: 0, stability: 0, difficulty: 0,
    due_at: now, reps: 0, lapses: 0, last_reviewed_at: null, flagged: false,
  }));
  const questions: Question[] = deck.questions.map((q) => ({
    id: newId(), ...inLesson, source_chunk_id: null, subtopic: q.subtopic, question_type: q.type, prompt: q.prompt, options_json: q.options,
    correct_answer: q.answer, explanation: q.explanation, source_quote: q.quote, flagged: false,
  }));
  await putBatch(
    [
      { table: "subjects", rows: subject ? [subject] : [] },
      { table: "lessons", rows: [lesson] },
      { table: "reviewers", rows: reviewers },
      { table: "flashcards", rows: cards },
      { table: "questions", rows: questions },
    ],
    database,
  );
  await setMeta(addedKey(deckId), lesson.id, database);
  return lesson.id;
}
