/**
 * Row types mirrored from supabase/migrations (plan §12). Timestamps are ISO-8601 strings.
 * `synced_at` is server-owned; the client never sends it.
 */

export type ISODate = string;
export type UUID = string;

/** user_id used for data created before signing in (claimed on first sign-in). */
export const LOCAL_USER_ID = "local";

export type OutputLanguage = "en" | "fil" | "match";
export type LessonStatus = "queued" | "processing" | "ready" | "basic" | "failed";
export type GenerationMode = "ai" | "byok" | "no_ai";
export type SourceType = "pdf" | "docx" | "pptx" | "txt" | "image" | "manual" | "web" | "youtube";
export type QuestionType = "mcq" | "tf" | "identification";
export type QuizMode = "lesson_instant" | "lesson_exam" | "subject_exam" | "weak_topics";
export type FlagItemType = "flashcard" | "question" | "reviewer";

type Synced = { synced_at?: ISODate };

export type Profile = Synced & {
  id: UUID;
  display_name: string | null;
  output_language: OutputLanguage;
  daily_reminder_time: string | null;
  timezone: string;
  created_at: ISODate;
  updated_at: ISODate;
};

export type Subject = Synced & {
  id: UUID;
  user_id: UUID;
  title: string;
  color_hex: string;
  icon: string | null;
  created_at: ISODate;
  updated_at: ISODate;
};

export type Lesson = Synced & {
  id: UUID;
  user_id: UUID;
  subject_id: UUID;
  title: string;
  status: LessonStatus;
  error_message: string | null;
  generation_mode: GenerationMode | null;
  created_at: ISODate;
  updated_at: ISODate;
};

export type Source = Synced & {
  id: UUID;
  user_id: UUID;
  lesson_id: UUID;
  source_type: SourceType;
  file_hash: string | null;
  storage_path: string | null;
  page_count: number | null;
  word_count: number | null;
  /** Where a web or YouTube lesson came from. Absent on rows from files. */
  source_url?: string | null;
  created_at: ISODate;
  updated_at: ISODate;
};

export type SourceChunk = Synced & {
  id: UUID;
  user_id: UUID;
  source_id: UUID;
  chunk_index: number;
  heading: string | null;
  text: string;
  created_at: ISODate;
  updated_at: ISODate;
};

export type KeyTerm = { term: string; definition: string };

export type Reviewer = Synced & {
  id: UUID;
  user_id: UUID;
  lesson_id: UUID;
  summary_markdown: string;
  key_terms_json: KeyTerm[];
  edited: boolean;
  created_at: ISODate;
  updated_at: ISODate;
};

export type Flashcard = Synced & {
  id: UUID;
  user_id: UUID;
  lesson_id: UUID;
  source_chunk_id: UUID | null;
  front_text: string;
  back_text: string;
  /** ts-fsrs State: 0 New, 1 Learning, 2 Review, 3 Relearning */
  fsrs_state: 0 | 1 | 2 | 3;
  stability: number;
  difficulty: number;
  due_at: ISODate;
  reps: number;
  lapses: number;
  /** Position in the FSRS learning/relearning steps (0 when not in steps). Optional for rows written before Phase 3. */
  learning_steps?: number;
  last_reviewed_at: ISODate | null;
  edited: boolean;
  flagged: boolean;
  created_at: ISODate;
  updated_at: ISODate;
};

export type FlashcardReview = Synced & {
  id: UUID;
  user_id: UUID;
  flashcard_id: UUID;
  rating: 1 | 2 | 3 | 4;
  reviewed_at: ISODate;
  elapsed_days: number;
};

export type Question = Synced & {
  id: UUID;
  user_id: UUID;
  lesson_id: UUID;
  source_chunk_id: UUID | null;
  subtopic: string | null;
  question_type: QuestionType;
  prompt: string;
  options_json: string[];
  correct_answer: string;
  explanation: string | null;
  source_quote: string | null;
  edited: boolean;
  flagged: boolean;
  created_at: ISODate;
  updated_at: ISODate;
};

export type QuizAttempt = Synced & {
  id: UUID;
  user_id: UUID;
  subject_id: UUID;
  lesson_id: UUID | null;
  mode: QuizMode;
  score: number;
  total_questions: number;
  started_at: ISODate;
  completed_at: ISODate | null;
  updated_at: ISODate;
};

export type QuizAttemptAnswer = Synced & {
  id: UUID;
  user_id: UUID;
  attempt_id: UUID;
  question_id: UUID;
  answer: string | null;
  is_correct: boolean;
  time_ms: number | null;
  created_at: ISODate;
};

export type Flag = Synced & {
  id: UUID;
  user_id: UUID;
  item_type: FlagItemType;
  item_id: UUID;
  reason: string | null;
  created_at: ISODate;
  updated_at: ISODate;
};

/** A queued local change waiting to be pushed (plan §11). */
export type OutboxEntry = {
  seq?: number;
  table: SyncTableName;
  op: "upsert" | "delete";
  row_id: UUID;
  /** Snapshot of the row at write time (upserts only). */
  payload: Record<string, unknown> | null;
  created_at: ISODate;
  attempts: number;
  last_error: string | null;
};

export type MetaEntry = { key: string; value: unknown };

export type SyncTableName =
  | "profiles"
  | "subjects"
  | "lessons"
  | "sources"
  | "source_chunks"
  | "reviewers"
  | "flashcards"
  | "flashcard_reviews"
  | "questions"
  | "quiz_attempts"
  | "quiz_attempt_answers"
  | "flags";
