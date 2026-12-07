import { REVIEW_QUEUE } from "@/config/study";
import type { Flashcard } from "@/data/types";

import { endOfLocalDay } from "./time";

/**
 * The daily review queue (plan §8.D). Due today = due before the end of the student's local
 * day. Order: learning/relearning cards first, then reviews (most overdue first), then new
 * cards up to today's allowance. Flagged cards never appear.
 */
export type QueueCard = Pick<Flashcard, "id" | "fsrs_state" | "due_at" | "flagged" | "created_at">;

export type DailyQueue<T extends QueueCard> = { learning: T[]; review: T[]; fresh: T[]; total: number };

export function buildDailyQueue<T extends QueueCard>(
  cards: T[],
  now: Date,
  opts: { newIntroducedToday: number; newPerDay?: number; maxReviews?: number } = { newIntroducedToday: 0 },
): DailyQueue<T> {
  const end = endOfLocalDay(now).toISOString();
  const usable = cards.filter((c) => !c.flagged);
  const byDue = (a: T, b: T) => a.due_at.localeCompare(b.due_at);
  const learning = usable.filter((c) => (c.fsrs_state === 1 || c.fsrs_state === 3) && c.due_at <= end).sort(byDue);
  const review = usable
    .filter((c) => c.fsrs_state === 2 && c.due_at <= end)
    .sort(byDue)
    .slice(0, opts.maxReviews ?? REVIEW_QUEUE.maxReviewsPerSession);
  const allowance = Math.max(0, (opts.newPerDay ?? REVIEW_QUEUE.newPerDay) - opts.newIntroducedToday);
  const fresh = usable
    .filter((c) => c.fsrs_state === 0)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .slice(0, allowance);
  return { learning, review, fresh, total: learning.length + review.length + fresh.length };
}

/** Flattened session order (learning, reviews, new). */
export const queueOrder = <T extends QueueCard>(q: DailyQueue<T>): T[] => [...q.learning, ...q.review, ...q.fresh];

/**
 * In-session scheduling: after a rating, a card that is due again within the learn-ahead
 * window comes back later in this session (sorted by due time), otherwise it leaves.
 */
export function requeue<T extends { id: string; due_at: string }>(remaining: T[], updated: T, now: Date): T[] {
  const rest = remaining.filter((c) => c.id !== updated.id);
  if (Date.parse(updated.due_at) - now.getTime() > REVIEW_QUEUE.learnAheadMs) return rest;
  // Place it after cards that are already due, before later ones; never first if others wait.
  const idx = rest.findIndex((c) => c.due_at > updated.due_at);
  const at = idx === -1 ? rest.length : Math.max(1, idx);
  return [...rest.slice(0, at), updated, ...rest.slice(at)];
}
