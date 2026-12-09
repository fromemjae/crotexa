import { DefaultScheduler, Rating } from "ts-fsrs";

import { FSRS_CONFIG } from "@/config/study";
import type { Flashcard } from "@/data/types";

/**
 * FSRS on the phone (plan §8.D) with ts-fsrs v6. Maps our flashcard rows to the scheduler's
 * card shape and back; the scheduler itself is built once and reused.
 */
export { Rating };
export type Grade = 1 | 2 | 3 | 4;

export type Scheduler = Awaited<ReturnType<typeof createScheduler>>;
const createScheduler = () =>
  DefaultScheduler({
    version: FSRS_CONFIG.version,
    desiredRetention: FSRS_CONFIG.desiredRetention,
    enableShortTerm: true,
    learningSteps: [...FSRS_CONFIG.learningSteps],
    relearningSteps: [...FSRS_CONFIG.relearningSteps],
    maximumInterval: FSRS_CONFIG.maximumInterval,
    enableFuzz: FSRS_CONFIG.enableFuzz,
  });

let scheduler: Promise<Scheduler> | null = null;
export const getScheduler = () => (scheduler ??= createScheduler());

const STATUS = ["new", "learning", "review", "learning"] as const;

type SchedulableRow = Pick<Flashcard, "id" | "fsrs_state" | "stability" | "difficulty" | "due_at" | "reps" | "lapses" | "last_reviewed_at" | "learning_steps">;

function toCard(row: SchedulableRow) {
  const last = row.last_reviewed_at ? new Date(row.last_reviewed_at) : null;
  const due = new Date(row.due_at);
  return {
    cardId: row.id,
    state: row.fsrs_state,
    scheduleStatus: STATUS[row.fsrs_state],
    stability: row.stability,
    difficulty: row.difficulty,
    dueAt: due,
    lastReviewAt: last,
    reps: row.reps,
    lapses: row.lapses,
    scheduledDays: last ? Math.max(0, Math.round((due.getTime() - last.getTime()) / 86_400_000)) : 0,
    learningStep: row.learning_steps ?? 0,
  };
}

export type ReviewOutcome = {
  patch: Pick<Flashcard, "fsrs_state" | "stability" | "difficulty" | "due_at" | "reps" | "lapses" | "last_reviewed_at" | "learning_steps">;
  /** Days since the previous review (0 for a first review): stored on the review log. */
  elapsedDays: number;
};

export async function reviewCard(row: SchedulableRow, grade: Grade, now: Date): Promise<ReviewOutcome> {
  const s = await getScheduler();
  const { card } = s.review({ card: toCard(row) as never, grade, now });
  const c = card as unknown as ReturnType<typeof toCard>;
  const elapsedDays = row.last_reviewed_at ? Math.max(0, (now.getTime() - Date.parse(row.last_reviewed_at)) / 86_400_000) : 0;
  return {
    patch: {
      fsrs_state: c.state as Flashcard["fsrs_state"],
      stability: c.stability,
      difficulty: c.difficulty,
      due_at: c.dueAt.toISOString(),
      reps: c.reps,
      lapses: c.lapses,
      last_reviewed_at: now.toISOString(),
      learning_steps: c.learningStep ?? 0,
    },
    elapsedDays: Math.round(elapsedDays * 1000) / 1000,
  };
}

/** Due time for each grade, for the rating buttons ("10m", "3d"). */
export async function previewDue(row: SchedulableRow, now: Date): Promise<Record<Grade, Date>> {
  const s = await getScheduler();
  const out = {} as Record<Grade, Date>;
  for (const item of s.preview({ card: toCard(row) as never, now })) {
    const c = item.card as unknown as { dueAt: Date };
    out[item.grade as Grade] = c.dueAt;
  }
  return out;
}

/** Probability of recalling the card now (0–1); null for cards never reviewed. */
export function retrievabilityWith(s: Scheduler, row: SchedulableRow, now: Date): number | null {
  if (row.fsrs_state === 0 || !row.last_reviewed_at || row.stability <= 0) return null;
  const elapsed = Math.max(0, (now.getTime() - Date.parse(row.last_reviewed_at)) / 86_400_000);
  const r = s.model.forgettingCurve(toCard(row) as never, elapsed);
  return Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : null;
}

export async function retrievability(row: SchedulableRow, now: Date): Promise<number | null> {
  return retrievabilityWith(await getScheduler(), row, now);
}

/** "1m", "10m", "2h", "3d", "2mo", "1y" */
export function formatInterval(from: Date, to: Date): string {
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const min = Math.max(1, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (min < 60) return say(min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return say(h, "hour");
  const d = Math.round(h / 24);
  if (d < 30) return say(d, "day");
  const mo = Math.round(d / 30);
  return mo < 12 ? say(mo, "month") : say(Math.round((d / 365) * 10) / 10, "year");
}
