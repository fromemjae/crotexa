import { useCallback, useEffect, useState } from "react";

import { db } from "@/data/local/db";
import { newCardsIntroducedToday, recordReview } from "@/data/repos/study";
import type { Flashcard } from "@/data/types";
import { formatInterval, previewDue, type Grade } from "@/study/fsrs";
import { buildDailyQueue, queueOrder, requeue } from "@/study/queue";

import { telemetry } from "../shell/telemetry";

export type Scope = { lessonId?: string; subjectId?: string };

async function scopedCards(scope: Scope): Promise<Flashcard[]> {
  if (scope.lessonId) return db.flashcards.where("lesson_id").equals(scope.lessonId).toArray();
  if (scope.subjectId) {
    const lessons = await db.lessons.where("subject_id").equals(scope.subjectId).primaryKeys();
    return db.flashcards.where("lesson_id").anyOf(lessons as string[]).toArray();
  }
  return db.flashcards.toArray();
}

/**
 * One review session: the day's queue is fixed when the session starts (so cards don't jump
 * around), rated cards leave it unless they're due again within the learn-ahead window.
 */
export function useReviewSession(scope: Scope) {
  const [queue, setQueue] = useState<Flashcard[] | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [preview, setPreview] = useState<{ id: string; labels: Record<Grade, string> } | null>(null);
  const [done, setDone] = useState({ reviewed: 0, again: 0 });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void (async () => {
      const now = new Date();
      const [cards, introduced] = await Promise.all([scopedCards(scope), newCardsIntroducedToday(now)]);
      if (live) setQueue(queueOrder(buildDailyQueue(cards, now, { newIntroducedToday: introduced })));
    })();
    return () => {
      live = false;
    };
  }, [scope.lessonId, scope.subjectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = queue?.[0] ?? null;

  // One event per finished session (counts only).
  const finished = queue !== null && current === null && done.reviewed > 0;
  useEffect(() => {
    if (finished) void telemetry.track("review_session_done", { cards: done.reviewed, again: done.again });
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  // Next-interval labels for the rating buttons ("10m", "3d"…), computed per card.
  useEffect(() => {
    if (!current) return;
    const now = new Date();
    void previewDue(current, now).then((p) =>
      setPreview({ id: current.id, labels: { 1: formatInterval(now, p[1]), 2: formatInterval(now, p[2]), 3: formatInterval(now, p[3]), 4: formatInterval(now, p[4]) } }),
    );
  }, [current]);
  const intervals = preview && current && preview.id === current.id && preview.labels ? preview.labels : null;

  const rate = useCallback(
    async (grade: Grade) => {
      if (!current || busy) return;
      setBusy(true);
      try {
        const now = new Date();
        const next = await recordReview(current.id, grade, now);
        setQueue((q) => (q ? requeue(q, next, now) : q));
        setDone((d) => ({ reviewed: d.reviewed + 1, again: d.again + (grade === 1 ? 1 : 0) }));
        setRevealed(false);
      } finally {
        setBusy(false);
      }
    },
    [current, busy],
  );

  return { queue, current, revealed, reveal: () => setRevealed(true), rate, intervals, done, busy, remaining: queue?.length ?? 0 };
}
