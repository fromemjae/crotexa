import type { GenerationSettings } from "@/config/ai";
import { getMeta, setMeta } from "@/data/local/db";
import { createStore } from "@/lib/store";

/**
 * Generation jobs kept on the device (plan §6 "client-driven fallback"): a job survives app
 * restarts, waits for the daily reset or a connection, and resumes where it stopped (a lesson
 * whose reviewer is done only re-runs Call 2).
 */
export type GenJob = {
  lessonId: string;
  settings: GenerationSettings;
  /** Earliest time to run (ms). null = as soon as possible / online. */
  runAfter: number | null;
  attempts: number;
  /** Set once Call 1 has been saved, so a resume skips straight to Call 2. */
  subtopics?: string[];
};

const KEY = "gen.jobs";
export const SETTINGS_KEY = "gen.settings";

export async function listJobs(): Promise<GenJob[]> {
  return getMeta<GenJob[]>(KEY, []);
}

export async function upsertJob(job: GenJob): Promise<void> {
  const jobs = (await listJobs()).filter((j) => j.lessonId !== job.lessonId);
  await setMeta(KEY, [...jobs, job]);
}

export async function removeJob(lessonId: string): Promise<void> {
  await setMeta(KEY, (await listJobs()).filter((j) => j.lessonId !== lessonId));
}

/** Live progress for the lesson screen ("Writing your reviewer…"). Not persisted. */
export type Progress = { step: "reviewer" | "items"; startedAt: number };
export const generationProgress = createStore<Record<string, Progress | undefined>>({});
