export const APP = {
  name: "Cortexa",
  tagline: "Smart subject folders, instant reviewers, real mastery.",
  version: "1.0.0",
} as const;

/** Terms and Privacy Notice (src/features/legal). Change `version` when the text changes. */
export const LEGAL = { version: "2026-12-10.2", effective: "December 10, 2026", minAge: 13 } as const;

/** JSON backups (plan §8.G). */
export const BACKUP = { format: "cortexa-backup", version: 1, maxBytes: 60 * 1024 * 1024 } as const;

/** On-device search (plan §8.A). */
export const SEARCH = { minChars: 2, perGroup: 20, snippetChars: 120 } as const;

/** Limits that the UI enforces locally (server limits arrive with the relay in Phase 2/4). */
export const LIMITS = {
  subjectTitleMax: 120,
  lessonTitleMax: 160,
  displayNameMax: 80,
  otpLength: 6,
  passwordMin: 8,
} as const;
