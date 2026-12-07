export const APP = {
  name: "Cortexa",
  tagline: "Smart subject folders, instant reviewers, real mastery.",
  version: "0.1.0",
  /** Shown in the privacy notice and settings. */
  privacyContact: "privacy@cortexa.example",
} as const;

/** Limits that the UI enforces locally (server limits arrive with the relay in Phase 2/4). */
export const LIMITS = {
  subjectTitleMax: 120,
  lessonTitleMax: 160,
  otpLength: 6,
  passwordMin: 8,
} as const;
