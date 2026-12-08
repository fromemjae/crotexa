/**
 * Shared decks (plan §14 Post-MVP). The database enforces these (migration 0008); this copy is
 * for messages and early checks, and a test keeps the two equal.
 */
export const SHARING = { maxPayloadBytes: 200_000, maxDecksPerUser: 20, expiresAfterDays: 120, hideAfterReports: 3 } as const;
