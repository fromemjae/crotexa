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
  const [preview, setPreview] = useState<{ id: string; label: string } | null>(null);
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

  // When "Next card" brings the current card back ("10 minutes", "3 days"…).
  useEffect(() => {
    if (!current) return;
    const now = new Date();
    void previewDue(current, now).then((p) => setPreview({ id: current.id, label: formatInterval(now, p[3]) }));
  }, [current]);
  const nextIn = preview && preview.id === current?.id ? preview.label : null;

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

  return { queue, current, revealed, reveal: () => setRevealed(true), rate, nextIn, done, remaining: queue?.length ?? 0 };
}
