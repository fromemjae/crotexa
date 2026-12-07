import { db } from "@/data/local/db";
import type { Question, QuizMode } from "@/data/types";
import { getScheduler } from "@/study/fsrs";
import { buildExam, buildLessonQuiz, buildWeakTopicsQuiz, shuffle } from "@/study/quizBuilder";

import { loadSubjectStats } from "../progress/stats";

export type QuizRequest = { mode: QuizMode; lessonId?: string; subjectId?: string; count: number };
export type QuizItem = Question & { shownOptions: string[] };
export type BuiltQuiz = { subjectId: string; lessonId: string | null; title: string; items: QuizItem[]; mix?: { weak: number; unseen: number; random: number } };

/** Assembles a quiz from IndexedDB (plan §8.E): lesson quiz, cumulative exam or weak topics. */
export async function buildQuiz(req: QuizRequest): Promise<BuiltQuiz | null> {
  const lesson = req.lessonId ? await db.lessons.get(req.lessonId) : undefined;
  const subjectId = req.subjectId ?? lesson?.subject_id;
  if (!subjectId) return null;
  const subject = await db.subjects.get(subjectId);
  if (!subject) return null;
  const withOptions = (qs: Question[]): QuizItem[] =>
    qs.map((q) => ({ ...q, shownOptions: q.question_type === "mcq" ? shuffle(q.options_json) : q.question_type === "tf" ? ["True", "False"] : [] }));

  if (req.mode === "lesson_instant" || req.mode === "lesson_exam") {
    if (!lesson) return null;
    const qs = await db.questions.where("lesson_id").equals(lesson.id).toArray();
    const answers = await db.quiz_attempt_answers.where("question_id").anyOf(qs.map((q) => q.id)).toArray();
    const lastSeen = new Map<string, string>();
    for (const a of answers) if ((lastSeen.get(a.question_id) ?? "") < a.created_at) lastSeen.set(a.question_id, a.created_at);
    return { subjectId, lessonId: lesson.id, title: lesson.title, items: withOptions(buildLessonQuiz(qs, req.count, lastSeen)) };
  }

  const stats = await loadSubjectStats(subjectId, await getScheduler());
  if (!stats) return null;
  const lessonIds = req.lessonId ? [req.lessonId] : stats.lessons.map((l) => l.lesson.id);
  const qs = await db.questions.where("lesson_id").anyOf(lessonIds).toArray();
  if (req.mode === "weak_topics") {
    return { subjectId, lessonId: req.lessonId ?? null, title: `${subject.title}: weak topics`, items: withOptions(buildWeakTopicsQuiz(qs, req.count, stats.subtopicMap)) };
  }
  const exam = buildExam(qs, req.count, { answered: stats.answeredQuestionIds, subtopics: stats.subtopicMap });
  return { subjectId, lessonId: null, title: `${subject.title}: exam`, items: withOptions(exam.questions), mix: exam.counts };
}
