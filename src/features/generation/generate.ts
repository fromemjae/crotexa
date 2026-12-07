import { AI_CLIENT, DEFAULT_GENERATION, type GenerationSettings } from "@/config/ai";
import { db, getMeta } from "@/data/local/db";
import { deleteRowCascade, patchRow, putRows } from "@/data/local/mutations";
import { getCurrentUserId } from "@/data/session";
import type { Flashcard, Lesson, Question, Reviewer, SourceChunk } from "@/data/types";
import { questionCounts } from "@/llm/counts";
import type { PromptChunk } from "@/llm/prompts";
import type { Call1Output, FlashcardItem, QuestionItem } from "@/llm/schemas";
import { newId } from "@/lib/id";
import { onReconnect } from "@/lib/platform/network";
import { nowIso } from "@/lib/time";

import { SETTINGS_KEY, generationProgress, listJobs, removeJob, upsertJob, type GenJob } from "./jobs";
import { callRelay, RelayCallError } from "./relayClient";

/**
 * Runs the 2-call pipeline for one lesson through the relay and saves the results locally
 * (they sync like any other edit). Every failure becomes an honest lesson state (plan §4).
 */

export async function loadGenerationSettings(): Promise<GenerationSettings> {
  return { ...DEFAULT_GENERATION, ...(await getMeta<Partial<GenerationSettings>>(SETTINGS_KEY, {})) };
}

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

const settingsFor = (s: GenerationSettings) => ({ language: s.language, difficulty: s.difficulty });

async function saveReviewer(lesson: Lesson, out: Call1Output) {
  const existing = await db.reviewers.where("lesson_id").equals(lesson.id).first();
  const fields = { summary_markdown: out.reviewer_markdown, key_terms_json: out.key_terms, edited: false };
  if (existing) await patchRow<Reviewer>("reviewers", existing.id, fields);
  else {
    const now = nowIso();
    await putRows<Reviewer>("reviewers", [{ id: newId(), user_id: getCurrentUserId(), lesson_id: lesson.id, ...fields, created_at: now, updated_at: now }]);
  }
}

async function saveItems(lesson: Lesson, items: { flashcards: FlashcardItem[]; questions: QuestionItem[] }, byShortId: Map<string, SourceChunk>) {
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

export type GenerationOutcome = "ready" | "queued" | "basic" | "failed" | "missing";

const tomorrowMessage = "Your reviewer will be ready tomorrow morning. Want to add your own free key to generate now?";

/** Runs (or resumes) one job. Never throws: the outcome is written to the lesson. */
export async function runJob(job: GenJob): Promise<GenerationOutcome> {
  const lesson = await db.lessons.get(job.lessonId);
  if (!lesson) {
    await removeJob(job.lessonId);
    return "missing";
  }
  const { prompt, byShortId } = await lessonChunks(lesson.id);
  if (prompt.length === 0) {
    await removeJob(lesson.id);
    await patchRow<Lesson>("lessons", lesson.id, { status: "basic", error_message: "Add a file to this lesson to generate a reviewer." });
    return "basic";
  }

  await upsertJob({ ...job, attempts: job.attempts + 1 });
  await patchRow<Lesson>("lessons", lesson.id, { status: "processing", error_message: null });
  const settings = settingsFor(job.settings);
  let subtopics = job.subtopics;
  try {
    if (!subtopics) {
      generationProgress.set({ [lesson.id]: { step: "reviewer", startedAt: Date.now() } });
      const { result } = await callRelay<Call1Output>({ step: "call1", lesson_id: lesson.id, title: lesson.title, chunks: prompt, settings });
      await saveReviewer(lesson, result);
      subtopics = result.subtopics;
      await upsertJob({ ...job, attempts: 0, subtopics, runAfter: null });
    }
    generationProgress.set({ [lesson.id]: { step: "items", startedAt: Date.now() } });
    const counts = { flashcards: job.settings.flashcards, ...questionCounts(job.settings.questions, job.settings.mix) };
    const { result } = await callRelay<{ flashcards: FlashcardItem[]; questions: QuestionItem[] }>({
      step: "call2", lesson_id: lesson.id, title: lesson.title, chunks: prompt, settings, subtopics, counts,
    });
    await saveItems(lesson, result, byShortId);
    await removeJob(lesson.id);
    await patchRow<Lesson>("lessons", lesson.id, { status: "ready", error_message: null, generation_mode: "ai" });
    return "ready";
  } catch (e) {
    return handleFailure(lesson, { ...job, subtopics, attempts: job.attempts + 1 }, e);
  } finally {
    generationProgress.set({ [lesson.id]: undefined });
  }
}

async function handleFailure(lesson: Lesson, job: GenJob, e: unknown): Promise<GenerationOutcome> {
  const err = e instanceof RelayCallError ? e : new RelayCallError("network", e instanceof Error ? e.message : String(e));
  const now = Date.now();
  const hasReviewer = Boolean(job.subtopics);
  const queue = async (runAfter: number | null, message: string) => {
    await upsertJob({ ...job, runAfter });
    await patchRow<Lesson>("lessons", lesson.id, { status: "queued", error_message: message });
    return "queued" as const;
  };
  switch (err.code) {
    case "all_providers_busy":
    case "user_quota": {
      const runAfter = err.runAfter ?? now + AI_CLIENT.retryDelayMs;
      const later = runAfter - now > AI_CLIENT.tomorrowThresholdMs;
      const msg = err.code === "user_quota" ? `${err.message} ${tomorrowMessage}` : later ? tomorrowMessage : "Free AI is busy. Cortexa will try again in a few minutes.";
      return queue(runAfter, msg);
    }
    case "offline":
    case "network":
      return queue(null, "Waiting for a connection. Generation continues when you're back online.");
    case "signed_out":
    case "not_configured":
    case "unauthorized":
      await removeJob(lesson.id);
      await patchRow<Lesson>("lessons", lesson.id, {
        status: hasReviewer ? "ready" : "basic",
        error_message: "Basic mode: sign in to generate a reviewer, cards and questions with AI.",
      });
      return "basic";
    default:
      if (job.attempts < AI_CLIENT.maxJobAttempts) return queue(now + AI_CLIENT.retryDelayMs, "The AI's answer didn't pass our checks. Trying again shortly.");
      await removeJob(lesson.id);
      await patchRow<Lesson>("lessons", lesson.id, { status: hasReviewer ? "ready" : "failed", error_message: `Generation failed: ${err.message}` });
      return "failed";
  }
}

/* ---------------------------------------------------------------------------------------
 * Runner: one job at a time, due jobs first; wakes on a timer, on reconnect and on enqueue.
 * ------------------------------------------------------------------------------------- */
let running = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

async function tick() {
  if (running) return;
  running = true;
  try {
    for (;;) {
      const now = Date.now();
      const due = (await listJobs()).filter((j) => j.runAfter === null || j.runAfter <= now).sort((a, b) => (a.runAfter ?? 0) - (b.runAfter ?? 0));
      const next = due[0];
      if (!next) break;
      const outcome = await runJob(next);
      if (outcome === "queued" && (await listJobs()).find((j) => j.lessonId === next.lessonId)?.runAfter === null) break; // offline: wait for reconnect
    }
  } finally {
    running = false;
    scheduleNext();
  }
}

async function scheduleNext() {
  if (timer) clearTimeout(timer);
  const pending = (await listJobs()).map((j) => j.runAfter).filter((t): t is number => t !== null);
  if (!pending.length) return;
  const wait = Math.max(1000, Math.min(...pending) - Date.now());
  timer = setTimeout(() => void tick(), Math.min(wait, 2 ** 31 - 1));
}

/** Starts the background runner once per app session (resumes jobs left by a closed tab). */
export function startGenerationRunner(): () => void {
  if (started) return () => undefined;
  started = true;
  void tick();
  const off = onReconnect(() => void tick());
  return () => {
    off();
    if (timer) clearTimeout(timer);
    started = false;
  };
}

/** Queues a lesson for generation and starts it now if possible. */
export async function enqueueGeneration(lessonId: string, settings?: GenerationSettings): Promise<void> {
  const s = settings ?? (await loadGenerationSettings());
  await upsertJob({ lessonId, settings: s, runAfter: null, attempts: 0 });
  await patchRow<Lesson>("lessons", lessonId, { status: "queued", error_message: null });
  void tick();
}
