/** No-AI ("Basic") mode limits (plan §7). Everything here runs on the phone, offline. */
export const NOAI = {
  maxCards: 30,
  maxQuestions: 20,
  /** Key points per reviewer section (definitions first, then paragraph lead sentences). */
  keyPointsPerSection: 6,
  /** A defined term is 1–6 words; a definition sentence is 5–60 words. */
  maxTermWords: 6,
  minSentenceWords: 5,
  maxSentenceWords: 60,
  /** Multiple choice needs this many defined terms (answer + 3 distractors). */
  mcqOptions: 4,
  /** Every Nth question is typed (identification) rather than multiple choice, for variety. */
  identificationEvery: 3,
} as const;
