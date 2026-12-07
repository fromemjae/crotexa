import { QUIZ } from "@/config/study";
import type { Question } from "@/data/types";

import { isWeak, type Accuracy } from "./mastery";

/**
 * Quiz and exam assembly (plan §8.E, §10). Flagged questions are never used. A cumulative exam
 * draws 50% from weak subtopics, 30% from questions never answered and 20% at random; a short
 * bucket is topped up from the others so the exam still reaches its length.
 */
export type Rng = () => number;

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

type Q = Pick<Question, "id" | "flagged" | "subtopic">;

/** Lesson quiz: unflagged questions, least-recently-seen first, then shuffled. */
export function buildLessonQuiz<T extends Q>(questions: T[], n: number, lastSeen: Map<string, string>, rng: Rng = Math.random): T[] {
  const pool = questions.filter((q) => !q.flagged);
  const ordered = shuffle(pool, rng).sort((a, b) => (lastSeen.get(a.id) ?? "").localeCompare(lastSeen.get(b.id) ?? ""));
  return shuffle(ordered.slice(0, n), rng);
}

export type ExamPlan<T> = { questions: T[]; counts: { weak: number; unseen: number; random: number } };

export function buildExam<T extends Q>(
  questions: T[],
  n: number,
  opts: { answered: Set<string>; subtopics: Map<string, Accuracy>; mix?: { weak: number; unseen: number; random: number }; rng?: Rng },
): ExamPlan<T> {
  const rng = opts.rng ?? Math.random;
  const mix = opts.mix ?? QUIZ.examMix;
  const pool = shuffle(
    questions.filter((q) => !q.flagged),
    rng,
  );
  const total = Math.min(n, pool.length);
  const sum = mix.weak + mix.unseen + mix.random || 1;
  const want = { weak: Math.round((total * mix.weak) / sum), unseen: Math.round((total * mix.unseen) / sum) };
  const weakSet = pool.filter((q) => q.subtopic && isWeak(opts.subtopics.get(q.subtopic.trim().toLowerCase())));
  const unseenSet = pool.filter((q) => !opts.answered.has(q.id));

  const chosen = new Set<string>();
  const take = (from: T[], k: number) => {
    let got = 0;
    for (const q of from) {
      if (got >= k) break;
      if (!chosen.has(q.id)) {
        chosen.add(q.id);
        got++;
      }
    }
    return got;
  };
  const counts = { weak: take(weakSet, want.weak), unseen: 0, random: 0 };
  counts.unseen = take(unseenSet, want.unseen);
  counts.random = take(pool, total - chosen.size); // random share + top-up for short buckets
  const byId = new Map(pool.map((q) => [q.id, q]));
  return { questions: shuffle([...chosen].map((id) => byId.get(id)!), rng), counts };
}

/** "Practice weak topics": only questions whose subtopic is weak. */
export function buildWeakTopicsQuiz<T extends Q>(questions: T[], n: number, subtopics: Map<string, Accuracy>, rng: Rng = Math.random): T[] {
  const weak = questions.filter((q) => !q.flagged && q.subtopic && isWeak(subtopics.get(q.subtopic.trim().toLowerCase())));
  return shuffle(weak, rng).slice(0, n);
}
