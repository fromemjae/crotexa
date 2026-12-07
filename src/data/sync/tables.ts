import type { SyncTableName } from "../types";

/**
 * How each mirrored table syncs.
 *  - "lww": mutable rows, last-write-wins on `updated_at` (server trigger enforces it too).
 *  - "append": immutable logs (review history, quiz answers); duplicates are ignored.
 * Order matters: parents before children so foreign keys hold on push.
 */
export type SyncStrategy = "lww" | "append";

export const SYNC_TABLES: readonly { name: SyncTableName; strategy: SyncStrategy }[] = [
  { name: "profiles", strategy: "lww" },
  { name: "subjects", strategy: "lww" },
  { name: "lessons", strategy: "lww" },
  { name: "sources", strategy: "lww" },
  { name: "source_chunks", strategy: "lww" },
  { name: "reviewers", strategy: "lww" },
  { name: "flashcards", strategy: "lww" },
  { name: "flashcard_reviews", strategy: "append" },
  { name: "questions", strategy: "lww" },
  { name: "quiz_attempts", strategy: "lww" },
  { name: "quiz_attempt_answers", strategy: "append" },
  { name: "flags", strategy: "lww" },
] as const;

export const TABLE_ORDER: Record<SyncTableName, number> = Object.fromEntries(
  SYNC_TABLES.map((t, i) => [t.name, i]),
) as Record<SyncTableName, number>;

export function strategyOf(table: SyncTableName): SyncStrategy {
  return SYNC_TABLES.find((t) => t.name === table)?.strategy ?? "lww";
}

/** Child tables to delete locally when a parent row is deleted (mirrors ON DELETE CASCADE). */
export const LOCAL_CASCADE: Partial<Record<SyncTableName, { table: SyncTableName; fk: string }[]>> = {
  subjects: [
    { table: "lessons", fk: "subject_id" },
    { table: "quiz_attempts", fk: "subject_id" },
  ],
  lessons: [
    { table: "sources", fk: "lesson_id" },
    { table: "reviewers", fk: "lesson_id" },
    { table: "flashcards", fk: "lesson_id" },
    { table: "questions", fk: "lesson_id" },
    { table: "quiz_attempts", fk: "lesson_id" },
  ],
  sources: [{ table: "source_chunks", fk: "source_id" }],
  flashcards: [{ table: "flashcard_reviews", fk: "flashcard_id" }],
  questions: [{ table: "quiz_attempt_answers", fk: "question_id" }],
  quiz_attempts: [{ table: "quiz_attempt_answers", fk: "attempt_id" }],
};
