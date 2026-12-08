import { AI_CLIENT, DEFAULT_GENERATION, type GenerationSettings } from "@/config/ai";
import { db, getMeta } from "@/data/local/db";
import { patchRow } from "@/data/local/mutations";
import type { Lesson } from "@/data/types";
import { questionCounts } from "@/llm/counts";
import type { Call1Output, FlashcardItem, QuestionItem } from "@/llm/schemas";
import { onReconnect } from "@/lib/platform/network";

import { announceReady } from "../push/push";
import { telemetry } from "../shell/telemetry";

import { BASIC_MESSAGE, buildBasicContent } from "./basicMode";
import { lessonChunks, saveItems, saveReviewer } from "./saveResults";

import { SETTINGS_KEY, generationProgress, listJobs, removeJob, upsertJob, type GenJob } from "./jobs";
import { callAi } from "./aiClient";
import { RelayCallError } from "./relayClient";

/**
 * Runs the 2-call pipeline for one lesson through the relay and saves the results locally
 * (they sync like any other edit). Every failure becomes an honest lesson state (plan §4).
 */

export async function loadGenerationSettings(): Promise<GenerationSettings> {
  return { ...DEFAULT_GENERATION, ...(await getMeta<Partial<GenerationSettings>>(SETTINGS_KEY, {})) };
}

const settingsFor = (s: GenerationSettings) => ({ language: s.language, difficulty: s.difficulty });

export type GenerationOutcome = "ready" | "queued" | "basic" | "failed" | "missing";

const tomorrowMessage = "Your reviewer will be ready tomorrow morning. Want to add your own free key to generate now?";

/** Runs (or resumes) one job. Never throws: the outcome is written to the lesson. */
export async function runJob(job: GenJob): Promise<GenerationOutcome> {
  const started = Date.now();
  const outcome = await runJobInner(job);
  // Plan §15: watch the "queued until tomorrow" rate. No content, only the outcome.
  if (outcome !== "missing") void telemetry.track("generation_outcome", { outcome, seconds: Math.round((Date.now() - started) / 1000) });
  return outcome;
}

async function runJobInner(job: GenJob): Promise<GenerationOutcome> {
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
  let usedByok = false;
  try {
    if (!subtopics) {
      generationProgress.set({ [lesson.id]: { step: "reviewer", startedAt: Date.now() } });
      const { result, source } = await callAi<Call1Output>({ step: "call1", lesson_id: lesson.id, title: lesson.title, chunks: prompt, settings });
      await saveReviewer(lesson, result);
      usedByok ||= source === "byok";
      subtopics = result.subtopics;
      await upsertJob({ ...job, attempts: 0, subtopics, runAfter: null });
    }
    generationProgress.set({ [lesson.id]: { step: "items", startedAt: Date.now() } });
    const counts = { flashcards: job.settings.flashcards, ...questionCounts(job.settings.questions, job.settings.mix) };
    const { result, source: itemsSource } = await callAi<{ flashcards: FlashcardItem[]; questions: QuestionItem[] }>({
      step: "call2", lesson_id: lesson.id, title: lesson.title, chunks: prompt, settings, subtopics, counts,
    });
    await saveItems(lesson, result, byShortId);
    usedByok ||= itemsSource === "byok";
    await removeJob(lesson.id);
    await patchRow<Lesson>("lessons", lesson.id, { status: "ready", error_message: null, generation_mode: usedByok ? "byok" : "ai" });
    await announceReady(lesson).catch(() => undefined);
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
    case "rate_limited":
    case "user_quota": {
      const runAfter = err.runAfter ?? now + AI_CLIENT.retryDelayMs;
      const later = runAfter - now > AI_CLIENT.tomorrowThresholdMs;
      const msg = err.code === "user_quota" ? `${err.message} ${tomorrowMessage}` : later ? tomorrowMessage : "Free AI is busy. Cortexa will try again in a few minutes.";
      // Waiting until tomorrow: make a Basic version now so there is something to study (plan §7).
      if (later && !hasReviewer) await buildBasicContent(lesson.id);
      return queue(runAfter, later && !hasReviewer ? `${msg} Meanwhile, a basic version is ready to study.` : msg);
    }
    case "offline":
    case "network":
      return queue(null, "Waiting for a connection. Generation continues when you're back online.");
    case "signed_out":
    case "not_configured":
    case "unauthorized":
    case "byok_invalid":
      await removeJob(lesson.id);
      if (!hasReviewer) await buildBasicContent(lesson.id);
      await patchRow<Lesson>("lessons", lesson.id, {
        status: hasReviewer ? "ready" : "basic",
        error_message: err.code === "byok_invalid" ? "Your Gemini key was refused, so Cortexa made a basic version. Check the key in Settings, then upgrade." : BASIC_MESSAGE.signedOut,
      });
      return "basic";
    default:
      if (job.attempts < AI_CLIENT.maxJobAttempts) return queue(now + AI_CLIENT.retryDelayMs, "The AI's answer didn't pass our checks. Trying again shortly.");
      await removeJob(lesson.id);
      if (!hasReviewer && (await buildBasicContent(lesson.id))) {
        await patchRow<Lesson>("lessons", lesson.id, { status: "basic", error_message: BASIC_MESSAGE.failed });
        return "basic";
      }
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
