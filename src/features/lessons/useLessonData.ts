import { useLiveQuery } from "dexie-react-hooks";

import { db } from "@/data/local/db";

/** Everything a lesson's screens show, live from IndexedDB. null = not found. */
export function useLessonData(id: string | undefined) {
  return useLiveQuery(async () => {
    if (!id) return null;
    const lesson = await db.lessons.get(id);
    if (!lesson) return null;
    const [subject, reviewer, cards, questions, sources] = await Promise.all([
      db.subjects.get(lesson.subject_id),
      db.reviewers.where("lesson_id").equals(id).first(),
      db.flashcards.where("lesson_id").equals(id).sortBy("created_at"),
      db.questions.where("lesson_id").equals(id).sortBy("created_at"),
      db.sources.where("lesson_id").equals(id).sortBy("created_at"),
    ]);
    return { lesson, subject, reviewer: reviewer ?? null, cards, questions, sources };
  }, [id]);
}

export type LessonData = NonNullable<ReturnType<typeof useLessonData>>;
