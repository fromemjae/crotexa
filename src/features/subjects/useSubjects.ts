import { useLiveQuery } from "dexie-react-hooks";

import { db } from "@/data/local/db";
import { newCardsIntroducedToday } from "@/data/repos/study";
import { buildDailyQueue } from "@/study/queue";
import type { Lesson, Subject } from "@/data/types";

export type SubjectSummary = Subject & { lessonCount: number; cardCount: number; dueCount: number };

/** All subjects, newest activity first, with lesson / card / due counts. Live from IndexedDB. */
export function useSubjectSummaries(): SubjectSummary[] | undefined {
  return useLiveQuery(async () => {
    const now = new Date();
    const [subjects, lessons, cards, introduced] = await Promise.all([
      db.subjects.orderBy("updated_at").reverse().toArray(),
      db.lessons.toArray(),
      db.flashcards.toArray(),
      newCardsIntroducedToday(now),
    ]);
    const lessonSubject = new Map(lessons.map((l) => [l.id, l.subject_id]));
    return subjects.map((s) => {
      const subjectCards = cards.filter((c) => lessonSubject.get(c.lesson_id) === s.id && !c.flagged);
      return {
        ...s,
        lessonCount: lessons.filter((l) => l.subject_id === s.id).length,
        cardCount: subjectCards.length,
        dueCount: buildDailyQueue(subjectCards, now, { newIntroducedToday: introduced }).total,
      };
    });
  }, []);
}

export function useSubject(id: string | undefined): Subject | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.subjects.get(id)) ?? null) : null), [id]);
}

export type LessonSummary = Lesson & { cardCount: number; questionCount: number };

export function useLessons(subjectId: string | undefined): LessonSummary[] | undefined {
  return useLiveQuery(async () => {
    if (!subjectId) return [];
    const lessons = await db.lessons.where("subject_id").equals(subjectId).sortBy("created_at");
    const ids = lessons.map((l) => l.id);
    const [cards, questions] = await Promise.all([
      db.flashcards.where("lesson_id").anyOf(ids).toArray(),
      db.questions.where("lesson_id").anyOf(ids).toArray(),
    ]);
    return lessons.map((l) => ({
      ...l,
      cardCount: cards.filter((c) => c.lesson_id === l.id).length,
      questionCount: questions.filter((q) => q.lesson_id === l.id).length,
    }));
  }, [subjectId]);
}

/** Cards due now across all subjects (FSRS queue arrives in Phase 3; due_at is already set). */
/** Cards in today's review queue: due by the end of the local day, plus today's new-card allowance. */
export function useDueCount(): number | undefined {
  return useLiveQuery(async () => {
    const now = new Date();
    const [cards, introduced] = await Promise.all([db.flashcards.toArray(), newCardsIntroducedToday(now)]);
    return buildDailyQueue(cards, now, { newIntroducedToday: introduced }).total;
  }, []);
}
