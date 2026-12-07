/**
 * Study engine settings (plan §8.D–F, §10). Every tunable number for spaced repetition,
 * quizzes and mastery lives here.
 */
export const FSRS_CONFIG = {
  /** FSRS-6 uses stability + difficulty only, which is what the schema stores (plan §12). */
  version: "FSRS-6",
  desiredRetention: 0.9,
  learningSteps: ["1m", "10m"],
  relearningSteps: ["10m"],
  maximumInterval: 3650,
  enableFuzz: true,
} as const;

export const REVIEW_QUEUE = {
  /** New cards introduced per local day (across all subjects). */
  newPerDay: 20,
  /** Upper bound on one session's due reviews. */
  maxReviewsPerSession: 200,
  /** Learning cards due within this window are shown again in the same session. */
  learnAheadMs: 20 * 60_000,
} as const;

export const QUIZ = {
  lessonDefault: 10,
  examDefault: 20,
  min: 5,
  max: 50,
  /** Exam mode timer: seconds per question. */
  secondsPerQuestion: 60,
  /** Cumulative exam mix (plan §10): weak subtopics / unseen / random, in percent. */
  examMix: { weak: 50, unseen: 30, random: 20 },
} as const;

export const MASTERY = {
  /** Last N answers per subtopic count toward its accuracy. */
  lastAnswersPerSubtopic: 20,
  /** Recency weighting: an answer this many days old counts half. */
  halfLifeDays: 14,
  quizWeight: 0.6,
  retentionWeight: 0.4,
  /** "Not enough data" until this many answered questions or reviewed cards. */
  minAnswers: 10,
  minReviewedCards: 10,
  /** Weak subtopic: accuracy below this with at least weakMinAnswers answers. */
  weakBelow: 0.75,
  weakMinAnswers: 5,
} as const;
