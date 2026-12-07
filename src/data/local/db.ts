import { Dexie, type EntityTable } from "dexie";

import type {
  Flag,
  Flashcard,
  FlashcardReview,
  Lesson,
  MetaEntry,
  OutboxEntry,
  Profile,
  Question,
  QuizAttempt,
  QuizAttemptAnswer,
  Reviewer,
  Source,
  SourceChunk,
  Subject,
} from "../types";

/**
 * Local-first IndexedDB mirror (plan §11). Every screen reads from here; the network only
 * moves rows in and out via the outbox / pull engine in src/data/sync.
 *
 * Index notes: booleans (flagged, edited) are not indexable in IndexedDB, so filter in memory.
 */
export class CortexaDB extends Dexie {
  profiles!: EntityTable<Profile, "id">;
  subjects!: EntityTable<Subject, "id">;
  lessons!: EntityTable<Lesson, "id">;
  sources!: EntityTable<Source, "id">;
  source_chunks!: EntityTable<SourceChunk, "id">;
  reviewers!: EntityTable<Reviewer, "id">;
  flashcards!: EntityTable<Flashcard, "id">;
  flashcard_reviews!: EntityTable<FlashcardReview, "id">;
  questions!: EntityTable<Question, "id">;
  quiz_attempts!: EntityTable<QuizAttempt, "id">;
  quiz_attempt_answers!: EntityTable<QuizAttemptAnswer, "id">;
  flags!: EntityTable<Flag, "id">;
  outbox!: EntityTable<OutboxEntry, "seq">;
  meta!: EntityTable<MetaEntry, "key">;

  constructor(name = "cortexa") {
    super(name);
    this.version(1).stores({
      profiles: "id",
      subjects: "id, user_id, updated_at",
      lessons: "id, user_id, subject_id, updated_at",
      sources: "id, user_id, lesson_id, file_hash",
      source_chunks: "id, user_id, source_id, [source_id+chunk_index]",
      reviewers: "id, user_id, lesson_id",
      flashcards: "id, user_id, lesson_id, due_at",
      flashcard_reviews: "id, user_id, flashcard_id, reviewed_at",
      questions: "id, user_id, lesson_id, subtopic",
      quiz_attempts: "id, user_id, subject_id, lesson_id, started_at",
      quiz_attempt_answers: "id, user_id, attempt_id, question_id",
      flags: "id, user_id, [item_type+item_id]",
      outbox: "++seq, table, row_id",
      meta: "key",
    });
  }
}

export const db = new CortexaDB();

/** Tables that hold user data (everything except the outbox and meta). */
export const USER_TABLES = [
  "profiles",
  "subjects",
  "lessons",
  "sources",
  "source_chunks",
  "reviewers",
  "flashcards",
  "flashcard_reviews",
  "questions",
  "quiz_attempts",
  "quiz_attempt_answers",
  "flags",
] as const;

export async function getMeta<T>(key: string, fallback: T, database: CortexaDB = db): Promise<T> {
  const row = await database.meta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta(key: string, value: unknown, database: CortexaDB = db): Promise<void> {
  await database.meta.put({ key, value });
}
