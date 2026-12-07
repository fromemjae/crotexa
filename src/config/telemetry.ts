import { env } from "./env";

/** Crash reports and product events (plan §3, §4 "Sentry/PostHog limits hit → Supabase tables"). */
export const TELEMETRY = {
  sentryDsn: env.sentryDsn,
  posthogKey: env.posthogKey,
  posthogHost: (env.posthogHost ?? "https://us.i.posthog.com").replace(/\/$/, ""),
  /** Per app session, so a crash loop can't burn the free quotas. */
  maxErrorsPerSession: 20,
  maxEventsPerSession: 150,
  /** Reports waiting for a connection or sign-in. Oldest dropped first. */
  maxQueued: 50,
  sendTimeoutMs: 8_000,
} as const;
