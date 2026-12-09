import { beforeEach, describe, expect, it } from "vitest";

import { setCurrentUserId } from "@/data/session";
import { finishAttempt, newCardsIntroducedToday, recordAnswer, recordReview, startAttempt } from "@/data/repos/study";
import type { Flashcard, Question } from "@/data/types";
import { loadSubjectStats } from "@/features/progress/stats";
import { formatInterval, getScheduler, previewDue, retrievability, reviewCard } from "@/study/fsrs";
import { editDistance, isCorrect, normalizeAnswer } from "@/study/grading";
import { isWeak, lessonMastery, lessonQuizAccuracy, meanRetention, streak, subjectMastery, subtopicAccuracy, weightedAccuracy } from "@/study/mastery";
import { buildDailyQueue, queueOrder, requeue } from "@/study/queue";
import { buildExam, buildLessonQuiz, buildWeakTopicsQuiz } from "@/study/quizBuilder";
import { findQuote } from "@/study/sourceMatch";
import { localDayKey } from "@/study/time";

import { freshDb } from "./helpers";

const NOW = new Date("2026-12-07T02:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const DAY = 86_400_000;

function card(id: string, over: Partial<Flashcard> = {}): Flashcard {
  return {
    id, user_id: "u", lesson_id: "L1", source_chunk_id: null, front_text: "f", back_text: "b", fsrs_state: 0, stability: 0, difficulty: 0,
    due_at: NOW.toISOString(), reps: 0, lapses: 0, last_reviewed_at: null, edited: false, flagged: false,
    created_at: "2026-12-01T00:00:00.000Z", updated_at: "2026-12-01T00:00:00.000Z", ...over,
  };
}

/** Seeded RNG so shuffles are reproducible. */
const rng = (seed = 7) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe("FSRS scheduling (ts-fsrs v6, FSRS-6)", () => {
  it("moves a new card through the learning steps, then into review", async () => {
    const first = await reviewCard(card("a"), 3, NOW);
    expect(first.patch).toMatchObject({ fsrs_state: 1, reps: 1, learning_steps: 1, last_reviewed_at: NOW.toISOString() });
    expect(Date.parse(first.patch.due_at) - NOW.getTime()).toBe(10 * 60_000); // second step: 10 min
    const later = new Date(Date.parse(first.patch.due_at));
    const second = await reviewCard({ ...card("a"), ...first.patch }, 3, later);
    expect(second.patch.fsrs_state).toBe(2);
    expect(Date.parse(second.patch.due_at) - later.getTime()).toBeGreaterThanOrEqual(DAY);
  });

  it("Again on a review card lapses it into relearning", async () => {
    const reviewed = card("b", { fsrs_state: 2, stability: 10, difficulty: 5, reps: 4, last_reviewed_at: iso(NOW.getTime() - 10 * DAY) });
    const { patch, elapsedDays } = await reviewCard(reviewed, 1, NOW);
    expect(patch).toMatchObject({ fsrs_state: 3, lapses: 1, reps: 5 });
    expect(elapsedDays).toBe(10);
    expect(patch.stability).toBeLessThan(10);
  });

  it("orders preview intervals Again < Hard < Good < Easy and formats them", async () => {
    const reviewed = card("c", { fsrs_state: 2, stability: 8, difficulty: 5, reps: 3, last_reviewed_at: iso(NOW.getTime() - 8 * DAY) });
    const p = await previewDue(reviewed, NOW);
    expect(p[1] < p[2] && p[2] < p[3] && p[3] < p[4]).toBe(true);
    expect(formatInterval(NOW, new Date(NOW.getTime() + 10 * 60_000))).toBe("10 minutes");
    expect(formatInterval(NOW, new Date(NOW.getTime() + 3 * DAY))).toBe("3 days");
    expect(formatInterval(NOW, new Date(NOW.getTime() + 90 * DAY))).toBe("3 months");
  });

  it("computes retrievability that decays with time", async () => {
    const reviewed = card("d", { fsrs_state: 2, stability: 5, difficulty: 5, reps: 2, last_reviewed_at: NOW.toISOString() });
    const soon = (await retrievability(reviewed, new Date(NOW.getTime() + DAY)))!;
    const late = (await retrievability(reviewed, new Date(NOW.getTime() + 20 * DAY)))!;
    expect(soon).toBeGreaterThan(0.9);
    expect(late).toBeLessThan(soon);
    expect(await retrievability(card("new"), NOW)).toBeNull();
    // At t = stability, FSRS predicts ≈ 90% recall.
    expect((await retrievability(reviewed, new Date(NOW.getTime() + 5 * DAY)))!).toBeCloseTo(0.9, 2);
  });
});

describe("daily queue", () => {
  it("orders learning, then most-overdue reviews, then capped new cards; skips flagged and future", () => {
    const cards = [
      card("new1", { created_at: "2026-12-01T00:00:01Z" }),
      card("new2", { created_at: "2026-12-01T00:00:02Z" }),
      card("new3", { created_at: "2026-12-01T00:00:03Z" }),
      card("rev-late", { fsrs_state: 2, due_at: iso(NOW.getTime() - 3 * DAY) }),
      card("rev-now", { fsrs_state: 2, due_at: NOW.toISOString() }),
      card("rev-future", { fsrs_state: 2, due_at: iso(NOW.getTime() + 3 * DAY) }),
      card("learn", { fsrs_state: 1, due_at: iso(NOW.getTime() + 5 * 60_000) }),
      card("flagged", { fsrs_state: 2, due_at: NOW.toISOString(), flagged: true }),
    ];
    const q = buildDailyQueue(cards, NOW, { newIntroducedToday: 18, newPerDay: 20 });
    expect(queueOrder(q).map((c) => c.id)).toEqual(["learn", "rev-late", "rev-now", "new1", "new2"]);
    expect(buildDailyQueue(cards, NOW, { newIntroducedToday: 25 }).fresh).toHaveLength(0);
  });

  it("re-queues a card due again within the session, drops one due later", () => {
    const rest = [card("x", { due_at: NOW.toISOString() }), card("y", { due_at: NOW.toISOString() })];
    const soon = card("a", { due_at: iso(NOW.getTime() + 60_000) });
    expect(requeue([soon, ...rest], soon, NOW).map((c) => c.id)).toEqual(["x", "y", "a"]);
    const tomorrow = card("a", { due_at: iso(NOW.getTime() + DAY) });
    expect(requeue([tomorrow, ...rest], tomorrow, NOW).map((c) => c.id)).toEqual(["x", "y"]);
  });
});

describe("answer checking", () => {
  const ident = { question_type: "identification" as const, correct_answer: "Mitochondrion" };
  it("forgives case, accents, articles and one typo on identification", () => {
    expect(isCorrect(ident, " the mitochondrion! ")).toBe(true);
    expect(isCorrect(ident, "mitocondrion")).toBe(true);
    expect(isCorrect(ident, "ribosome")).toBe(false);
    expect(isCorrect({ question_type: "identification", correct_answer: "Emilio Aguinaldo" }, "emilio aguinaldó")).toBe(true);
    expect(isCorrect({ question_type: "identification", correct_answer: "DNA" }, "RNA")).toBe(false); // short answers: exact only
  });
  it("requires the exact option for MCQ and true/false", () => {
    expect(isCorrect({ question_type: "mcq", correct_answer: "Oxygen" }, "oxygen")).toBe(true);
    expect(isCorrect({ question_type: "mcq", correct_answer: "Oxygen" }, "Oxygn")).toBe(false);
    expect(isCorrect({ question_type: "tf", correct_answer: "False" }, null)).toBe(false);
  });
  it("normalises and measures edits", () => {
    expect(normalizeAnswer("Ang  Katipunan")).toBe("katipunan");
    expect(editDistance("kitten", "sitting")).toBe(3);
  });
});

describe("mastery (plan §10)", () => {
  const t = NOW.getTime();
  const ans = (correct: boolean, daysAgo: number, subtopic = "Energy", lessonId = "L1") => ({ subtopic, lessonId, correct, at: iso(t - daysAgo * DAY) });

  it("weights recent answers more (half-life 14 days) and keeps only the last 20", () => {
    // wrong 14 days ago (weight .5), right today (weight 1): 1/1.5
    expect(weightedAccuracy([ans(false, 14), ans(true, 0)], t)!.accuracy).toBeCloseTo(2 / 3, 5);
    const many = [...Array.from({ length: 20 }, () => ans(true, 1)), ...Array.from({ length: 10 }, () => ans(false, 30))];
    expect(weightedAccuracy(many, t)).toEqual({ accuracy: 1, answers: 20 });
  });

  it("flags weak subtopics: < 75% with at least 5 answers", () => {
    const facts = [ans(true, 0), ans(false, 0), ans(false, 0), ans(true, 0), ans(false, 0), ans(true, 0, "Cells"), ans(false, 0, "Cells")];
    const m = subtopicAccuracy(facts, t);
    expect(isWeak(m.get("energy"))).toBe(true);
    expect(isWeak(m.get("cells"))).toBe(false); // only 2 answers
  });

  it("combines 0.6 quiz + 0.4 retention, falls back to either, needs 10 data points", () => {
    expect(lessonMastery({ accuracy: 0.8, answers: 12 }, { mean: 0.5, cards: 12 })).toMatchObject({ status: "ok", value: 0.6 * 0.8 + 0.4 * 0.5 });
    expect(lessonMastery({ accuracy: 0.8, answers: 12 }, { mean: 0.5, cards: 3 })).toMatchObject({ status: "ok", value: 0.8 });
    expect(lessonMastery(null, { mean: 0.7, cards: 10 })).toMatchObject({ status: "ok", value: 0.7 });
    expect(lessonMastery({ accuracy: 1, answers: 9 }, { mean: 1, cards: 9 })).toEqual({ status: "not_enough_data", answers: 9, reviewedCards: 9 });
  });

  it("weights subject mastery by question count and averages retention", () => {
    const ok = (value: number) => ({ status: "ok" as const, value, quiz: value, retention: null });
    expect(subjectMastery([{ mastery: ok(1), questionCount: 30 }, { mastery: ok(0.5), questionCount: 10 }, { mastery: { status: "not_enough_data", answers: 0, reviewedCards: 0 }, questionCount: 50 }])).toBeCloseTo(0.875, 5);
    expect(subjectMastery([])).toBeNull();
    expect(meanRetention([0.9, null, 0.7])).toEqual({ mean: 0.8, cards: 2 });
    expect(lessonQuizAccuracy([ans(true, 0, "A"), ans(true, 0, "A"), ans(false, 0, "B")], t)).toMatchObject({ answers: 3 });
  });

  it("counts a streak of consecutive local days, allowing today to be pending", () => {
    const prev = (k: string) => { const [y, m, d] = k.split("-").map(Number); return localDayKey(new Date(y!, m! - 1, d! - 1)); };
    expect(streak(new Set(["2026-12-05", "2026-12-06", "2026-12-07"]), "2026-12-07", prev)).toBe(3);
    expect(streak(new Set(["2026-12-05", "2026-12-06"]), "2026-12-07", prev)).toBe(2);
    expect(streak(new Set(["2026-12-04"]), "2026-12-07", prev)).toBe(0);
  });
});

describe("quiz and exam building", () => {
  const q = (id: string, subtopic: string, flagged = false) => ({ id, subtopic, flagged });
  it("never uses flagged questions and prefers least-recently-seen", () => {
    const qs = [q("a", "x"), q("b", "x"), q("c", "x", true), q("d", "x")];
    const picked = buildLessonQuiz(qs, 2, new Map([["a", "2026-12-06"], ["b", "2026-12-05"]]), rng());
    expect(picked.map((p) => p.id).sort()).toEqual(["b", "d"]);
  });

  it("builds a 50/30/20 exam: weak subtopics, unseen, random", () => {
    const qs = [
      ...Array.from({ length: 10 }, (_, i) => q(`w${i}`, "Weak")),
      ...Array.from({ length: 10 }, (_, i) => q(`u${i}`, "Strong")),
      ...Array.from({ length: 10 }, (_, i) => q(`s${i}`, "Strong")),
      q("flag", "Weak", true),
    ];
    const answered = new Set([...Array.from({ length: 10 }, (_, i) => `w${i}`), ...Array.from({ length: 10 }, (_, i) => `s${i}`)]);
    const subtopics = new Map([["weak", { accuracy: 0.4, answers: 10 }], ["strong", { accuracy: 0.95, answers: 10 }]]);
    const exam = buildExam(qs, 10, { answered, subtopics, rng: rng() });
    expect(exam.questions).toHaveLength(10);
    expect(exam.counts).toEqual({ weak: 5, unseen: 3, random: 2 });
    // ≥ 5 from the weak subtopic (the random 20% may add more), ≥ 3 never answered
    expect(exam.questions.filter((x) => x.id.startsWith("w")).length).toBeGreaterThanOrEqual(5);
    expect(exam.questions.filter((x) => x.id.startsWith("u")).length).toBeGreaterThanOrEqual(3);
    expect(exam.questions.some((x) => x.id === "flag")).toBe(false);
    expect(new Set(exam.questions.map((x) => x.id)).size).toBe(10);
  });

  it("tops up short buckets so the exam still reaches its length", () => {
    const qs = Array.from({ length: 8 }, (_, i) => q(`s${i}`, "Strong"));
    const exam = buildExam(qs, 6, { answered: new Set(qs.map((x) => x.id)), subtopics: new Map(), rng: rng() });
    expect(exam.counts).toEqual({ weak: 0, unseen: 0, random: 6 });
    expect(buildExam(qs, 20, { answered: new Set(), subtopics: new Map(), rng: rng() }).questions).toHaveLength(8);
  });

  it("practice weak topics only draws weak-subtopic questions", () => {
    const subtopics = new Map([["weak", { accuracy: 0.5, answers: 6 }]]);
    expect(buildWeakTopicsQuiz([q("a", "Weak"), q("b", "Other"), q("c", "weak", true)], 10, subtopics, rng()).map((x) => x.id)).toEqual(["a"]);
  });
});

describe("study writes and stats (IndexedDB)", () => {
  let database: ReturnType<typeof freshDb>;
  beforeEach(() => {
    database = freshDb();
    setCurrentUserId("u");
  });

  it("a rating saves the new schedule and an append-only log in one transaction", async () => {
    await database.flashcards.put(card("c1"));
    const next = await recordReview("c1", 3, NOW, database);
    expect(next.fsrs_state).toBe(1);
    expect(await database.flashcard_reviews.count()).toBe(1);
    const tables = (await database.outbox.toArray()).map((e) => e.table).sort();
    expect(tables).toEqual(["flashcard_reviews", "flashcards"]);
    expect(await newCardsIntroducedToday(NOW, database)).toBe(1);
    await recordReview("c1", 3, new Date(NOW.getTime() + 11 * 60_000), database);
    expect(await newCardsIntroducedToday(NOW, database)).toBe(1); // same card, still one new
  });

  it("records attempts and answers, scores them, and feeds subject stats", async () => {
    const now = new Date().toISOString();
    await database.subjects.put({ id: "S", user_id: "u", title: "Bio", color_hex: "#000", icon: null, created_at: now, updated_at: now });
    await database.lessons.put({ id: "L1", user_id: "u", subject_id: "S", title: "Cells", status: "ready", error_message: null, generation_mode: "ai", created_at: now, updated_at: now });
    const qs: Question[] = Array.from({ length: 10 }, (_, i) => ({
      id: `q${i}`, user_id: "u", lesson_id: "L1", source_chunk_id: null, subtopic: i < 5 ? "Energy" : "Cells", question_type: "mcq",
      prompt: "p", options_json: ["A", "B"], correct_answer: "A", explanation: null, source_quote: null, edited: false, flagged: false, created_at: now, updated_at: now,
    }));
    await database.questions.bulkPut(qs);
    const attempt = await startAttempt({ subjectId: "S", lessonId: "L1", mode: "lesson_instant", total: 10 }, database);
    await recordAnswer(attempt.id, { questionId: "q0", answer: "A", correct: true, timeMs: 1200 }, database);
    const done = await finishAttempt(
      attempt.id,
      qs.slice(1).map((x, i) => ({ questionId: x.id, answer: "B", correct: i >= 4, timeMs: null })),
      database,
    );
    expect(done).toMatchObject({ score: 6 });
    expect(done!.completed_at).toBeTruthy();

    const stats = (await loadSubjectStats("S", await getScheduler(), new Date(), database))!;
    const lesson = stats.lessons[0]!;
    expect(lesson.mastery).toMatchObject({ status: "ok" });
    expect(stats.weak.map((w) => w.subtopic)).toEqual(["Energy"]); // 1 of 5 right
    expect(stats.trend).toEqual([expect.objectContaining({ pct: 0.6, mode: "lesson_instant" })]);
    expect(stats.answeredQuestionIds.size).toBe(10);
  });
});


describe("View in source: quote location", () => {
  const text = "The mitochondrion is the site of cellular respiration, where glucose is broken down.";
  it("finds exact and loosely-punctuated quotes in the original text", () => {
    const r = findQuote(text, "site of cellular respiration")!;
    expect(text.slice(r[0], r[1])).toBe("site of cellular respiration");
    const loose = findQuote(text, "“Cellular respiration — where glucose”")!;
    expect(text.slice(loose[0], loose[1])).toBe("cellular respiration, where glucose");
  });
  it("returns null when the quote isn't there", () => {
    expect(findQuote(text, "ribosomes make proteins")).toBeNull();
    expect(findQuote(text, null)).toBeNull();
  });
});
