import { MASTERY } from "@/config/study";
import { db, type CortexaDB } from "@/data/local/db";
import { newCardsIntroducedToday } from "@/data/repos/study";
import type { Lesson, Question, QuizAttempt, Subject } from "@/data/types";
import { retrievabilityWith, type Scheduler } from "@/study/fsrs";
import {
  isWeak,
  lessonMastery,
  lessonQuizAccuracy,
  meanRetention,
  streak,
  subjectMastery,
  subtopicAccuracy,
  type Accuracy,
  type AnswerFact,
  type Mastery,
} from "@/study/mastery";
import { buildDailyQueue } from "@/study/queue";
import { addDays, localDayKey } from "@/study/time";

/**
 * On-device analytics (plan §8.F, §10). Loaders read IndexedDB first (so live queries track
 * them), then compute with the pure functions in src/study.
 */

export type SubtopicCell = { subtopic: string; accuracy: Accuracy | null; weak: boolean };
export type LessonStats = {
  lesson: Lesson;
  mastery: Mastery;
  questionCount: number;
  cardCount: number;
  dueToday: number;
  subtopics: SubtopicCell[];
};
export type WeakTopic = { subtopic: string; lessonId: string; lessonTitle: string; accuracy: number; answers: number };
export type TrendPoint = { at: string; pct: number; mode: QuizAttempt["mode"] };
export type SubjectStats = {
  subject: Subject;
  mastery: number | null;
  lessons: LessonStats[];
  weak: WeakTopic[];
  trend: TrendPoint[];
  /** Subject-wide subtopic accuracy, keyed by lower-cased subtopic (for exam building). */
  subtopicMap: Map<string, Accuracy>;
  answeredQuestionIds: Set<string>;
};

async function answerFacts(questions: Question[], database: CortexaDB): Promise<{ facts: AnswerFact[]; answered: Set<string>; lastSeen: Map<string, string> }> {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const rows = questions.length ? await database.quiz_attempt_answers.where("question_id").anyOf([...byId.keys()]).toArray() : [];
  const facts: AnswerFact[] = [];
  const lastSeen = new Map<string, string>();
  for (const r of rows) {
    const q = byId.get(r.question_id);
    if (!q) continue;
    facts.push({ subtopic: q.subtopic ?? "General", lessonId: q.lesson_id, correct: r.is_correct, at: r.created_at });
    if ((lastSeen.get(q.id) ?? "") < r.created_at) lastSeen.set(q.id, r.created_at);
  }
  return { facts, answered: new Set(rows.map((r) => r.question_id)), lastSeen };
}

/** `scheduler` is passed in already loaded: awaiting it inside a Dexie live query would stop
 *  Dexie from tracking the reads that follow. */
export async function loadSubjectStats(subjectId: string, scheduler: Scheduler, now = new Date(), database: CortexaDB = db): Promise<SubjectStats | null> {
  const subject = await database.subjects.get(subjectId);
  if (!subject) return null;
  const lessons = await database.lessons.where("subject_id").equals(subjectId).sortBy("created_at");
  const ids = lessons.map((l) => l.id);
  const [questions, cards, attempts] = await Promise.all([
    database.questions.where("lesson_id").anyOf(ids).toArray(),
    database.flashcards.where("lesson_id").anyOf(ids).toArray(),
    database.quiz_attempts.where("subject_id").equals(subjectId).toArray(),
  ]);
  const { facts, answered } = await answerFacts(questions, database);
  const introduced = await newCardsIntroducedToday(now, database);
  const t = now.getTime();

  const lessonStats: LessonStats[] = lessons.map((lesson) => {
    const lq = questions.filter((q) => q.lesson_id === lesson.id);
    const lc = cards.filter((c) => c.lesson_id === lesson.id);
    const lf = facts.filter((f) => f.lessonId === lesson.id);
    const subMap = subtopicAccuracy(lf, t);
    const names = [...new Set([...lq.map((q) => q.subtopic ?? "General"), ...lf.map((f) => f.subtopic)])];
    const retention = meanRetention(lc.filter((c) => !c.flagged).map((c) => retrievabilityWith(scheduler, c, now)));
    return {
      lesson,
      mastery: lessonMastery(lessonQuizAccuracy(lf, t), retention),
      questionCount: lq.length,
      cardCount: lc.length,
      dueToday: buildDailyQueue(lc, now, { newIntroducedToday: introduced }).total,
      subtopics: names.map((n) => {
        const acc = subMap.get(n.trim().toLowerCase()) ?? null;
        return { subtopic: n, accuracy: acc, weak: isWeak(acc) };
      }),
    };
  });

  const subtopicMap = subtopicAccuracy(facts, t);
  const weak: WeakTopic[] = [];
  for (const ls of lessonStats)
    for (const c of ls.subtopics)
      if (c.weak && c.accuracy) weak.push({ subtopic: c.subtopic, lessonId: ls.lesson.id, lessonTitle: ls.lesson.title, accuracy: c.accuracy.accuracy, answers: c.accuracy.answers });
  weak.sort((a, b) => a.accuracy - b.accuracy);

  const trend = attempts
    .filter((a) => a.completed_at && a.total_questions > 0)
    .sort((a, b) => a.completed_at!.localeCompare(b.completed_at!))
    .slice(-12)
    .map((a) => ({ at: a.completed_at!, pct: a.score / a.total_questions, mode: a.mode }));

  return {
    subject,
    mastery: subjectMastery(lessonStats.map((l) => ({ mastery: l.mastery, questionCount: l.questionCount }))),
    lessons: lessonStats,
    weak,
    trend,
    subtopicMap,
    answeredQuestionIds: answered,
  };
}

export type DayActivity = { key: string; label: string; reviews: number; answers: number };
export type Overview = {
  streak: number;
  dueToday: number;
  reviewsToday: number;
  week: DayActivity[];
  subjects: { subject: Subject; mastery: number | null; due: number }[];
  /** Weakest topics across every subject, lowest accuracy first. */
  weak: WeakTopic[];
};

export async function loadOverview(scheduler: Scheduler, now = new Date(), database: CortexaDB = db): Promise<Overview> {
  const [subjects, lessons, cards, reviews, answers] = await Promise.all([
    database.subjects.orderBy("updated_at").reverse().toArray(),
    database.lessons.toArray(),
    database.flashcards.toArray(),
    database.flashcard_reviews.where("reviewed_at").aboveOrEqual(addDays(now, -400).toISOString()).toArray(),
    database.quiz_attempt_answers.toArray(),
  ]);
  const days = new Set<string>();
  for (const r of reviews) days.add(localDayKey(new Date(r.reviewed_at)));
  for (const a of answers) days.add(localDayKey(new Date(a.created_at)));
  const todayKey = localDayKey(now);
  const prevKey = (key: string) => {
    const [y, m, d] = key.split("-").map(Number);
    return localDayKey(new Date(y!, m! - 1, d! - 1));
  };

  const week: DayActivity[] = [];
  for (let i = 6; i >= 0; i--) {
    const day = addDays(now, -i);
    const key = localDayKey(day);
    week.push({
      key,
      label: day.toLocaleDateString(undefined, { weekday: "narrow" }),
      reviews: reviews.filter((r) => localDayKey(new Date(r.reviewed_at)) === key).length,
      answers: answers.filter((a) => localDayKey(new Date(a.created_at)) === key).length,
    });
  }

  const lessonSubject = new Map(lessons.map((l) => [l.id, l.subject_id]));
  const introduced = await newCardsIntroducedToday(now, database);
  const perSubject = await Promise.all(subjects.map((s) => loadSubjectStats(s.id, scheduler, now, database)));
  return {
    streak: streak(days, todayKey, prevKey),
    dueToday: buildDailyQueue(cards, now, { newIntroducedToday: introduced }).total,
    reviewsToday: week.at(-1)?.reviews ?? 0,
    week,
    weak: perSubject.flatMap((s) => s?.weak ?? []).sort((a, b) => a.accuracy - b.accuracy),
    subjects: subjects.map((subject, i) => ({
      subject,
      mastery: perSubject[i]?.mastery ?? null,
      due: buildDailyQueue(cards.filter((c) => lessonSubject.get(c.lesson_id) === subject.id), now, { newIntroducedToday: introduced }).total,
    })),
  };
}

export const formatPct = (x: number) => `${Math.round(x * 100)}%`;
export const MIN_DATA_COPY = `Not enough data yet: answer ${MASTERY.minAnswers} questions or review ${MASTERY.minReviewedCards} cards.`;
