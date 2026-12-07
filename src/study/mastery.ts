import { MASTERY } from "@/config/study";

/**
 * Mastery & analytics (plan §10), pure functions over plain data:
 *  - subtopic accuracy: last 20 answers, recent ones weighted more (half-life 14 days)
 *  - lesson mastery: 0.6 × quiz accuracy + 0.4 × flashcard retention (whichever exists)
 *  - "Not enough data" until 10 answered questions or 10 reviewed cards
 *  - subject mastery: lesson mastery averaged, weighted by number of questions
 *  - weak subtopic: accuracy < 75% with at least 5 answers
 */
export type AnswerFact = { subtopic: string; lessonId: string; correct: boolean; at: string };

const DAY = 86_400_000;
const weight = (at: string, now: number) => Math.pow(0.5, Math.max(0, now - Date.parse(at)) / DAY / MASTERY.halfLifeDays);

export type Accuracy = { accuracy: number; answers: number };

/** Weighted accuracy of the most recent answers (any grouping). */
export function weightedAccuracy(answers: Pick<AnswerFact, "correct" | "at">[], now: number, lastN = MASTERY.lastAnswersPerSubtopic): Accuracy | null {
  const recent = [...answers].sort((a, b) => b.at.localeCompare(a.at)).slice(0, lastN);
  if (!recent.length) return null;
  let w = 0;
  let hit = 0;
  for (const a of recent) {
    const x = weight(a.at, now);
    w += x;
    if (a.correct) hit += x;
  }
  return { accuracy: w ? hit / w : 0, answers: recent.length };
}

export function subtopicAccuracy(answers: AnswerFact[], now: number): Map<string, Accuracy> {
  const groups = new Map<string, AnswerFact[]>();
  for (const a of answers) {
    const key = a.subtopic.trim().toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  const out = new Map<string, Accuracy>();
  for (const [k, list] of groups) {
    const acc = weightedAccuracy(list, now);
    if (acc) out.set(k, acc);
  }
  return out;
}

export const isWeak = (a: Accuracy | undefined | null) => Boolean(a && a.answers >= MASTERY.weakMinAnswers && a.accuracy < MASTERY.weakBelow);

/** Lesson quiz accuracy: subtopic accuracies combined, weighted by how many answers each has. */
export function lessonQuizAccuracy(answers: AnswerFact[], now: number): Accuracy | null {
  const subs = [...subtopicAccuracy(answers, now).values()];
  const n = subs.reduce((s, a) => s + a.answers, 0);
  if (!n) return null;
  return { accuracy: subs.reduce((s, a) => s + a.accuracy * a.answers, 0) / n, answers: n };
}

export type Mastery =
  | { status: "ok"; value: number; quiz: number | null; retention: number | null }
  | { status: "not_enough_data"; answers: number; reviewedCards: number };

export function lessonMastery(quiz: Accuracy | null, retention: { mean: number; cards: number } | null): Mastery {
  const answers = quiz?.answers ?? 0;
  const cards = retention?.cards ?? 0;
  const hasQuiz = answers >= MASTERY.minAnswers;
  const hasCards = cards >= MASTERY.minReviewedCards;
  if (!hasQuiz && !hasCards) return { status: "not_enough_data", answers, reviewedCards: cards };
  const q = hasQuiz ? quiz!.accuracy : null;
  const r = hasCards ? retention!.mean : null;
  const value = q !== null && r !== null ? MASTERY.quizWeight * q + MASTERY.retentionWeight * r : (q ?? r)!;
  return { status: "ok", value, quiz: q, retention: r };
}

/** Mean retrievability over reviewed cards (null when none). */
export function meanRetention(values: (number | null)[]): { mean: number; cards: number } | null {
  const xs = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return xs.length ? { mean: xs.reduce((a, b) => a + b, 0) / xs.length, cards: xs.length } : null;
}

/** Subject mastery: lesson masteries averaged, weighted by number of questions (≥ 1 each). */
export function subjectMastery(lessons: { mastery: Mastery; questionCount: number }[]): number | null {
  const ok = lessons.filter((l): l is { mastery: Extract<Mastery, { status: "ok" }>; questionCount: number } => l.mastery.status === "ok");
  if (!ok.length) return null;
  const w = ok.reduce((s, l) => s + Math.max(1, l.questionCount), 0);
  return ok.reduce((s, l) => s + l.mastery.value * Math.max(1, l.questionCount), 0) / w;
}

/** Consecutive local days with study activity, ending today (or yesterday if not yet today). */
export function streak(activityDays: Set<string>, todayKey: string, yesterdayKey: (key: string) => string): number {
  let key = activityDays.has(todayKey) ? todayKey : yesterdayKey(todayKey);
  let n = 0;
  while (activityDays.has(key)) {
    n++;
    key = yesterdayKey(key);
  }
  return n;
}
