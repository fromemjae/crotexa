/**
 * Public runtime configuration (EXPO_PUBLIC_* is inlined at build time and ships to the browser).
 * Only the Supabase anon key and relay URLs belong here; provider keys live in relay secrets.
 */
const read = (v: string | undefined) => (v && v.trim().length > 0 ? v.trim() : null);

export const env = {
  supabaseUrl: read(process.env.EXPO_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: read(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  relayPrimaryUrl: read(process.env.EXPO_PUBLIC_RELAY_PRIMARY_URL),
  relayBackupUrl: read(process.env.EXPO_PUBLIC_RELAY_BACKUP_URL),
  /** Optional (Phase 4): crash reports to Sentry and product events to PostHog (both have free
   *  plans without a card). Unset → both go to Supabase's client_errors / events tables. */
  sentryDsn: read(process.env.EXPO_PUBLIC_SENTRY_DSN),
  posthogKey: read(process.env.EXPO_PUBLIC_POSTHOG_KEY),
  posthogHost: read(process.env.EXPO_PUBLIC_POSTHOG_HOST),
  /** Optional: Cloudflare Turnstile site key; the secret goes in Supabase Auth → Bot protection. */
  turnstileSiteKey: read(process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY),
  /** Optional (Phase 5): web push public key (npm run push:keys). Unset → reminders are hidden. */
  vapidPublicKey: read(process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY),
  /** Who answers privacy requests (an email address), shown in the Privacy Notice. */
  privacyContact: read(process.env.EXPO_PUBLIC_PRIVACY_CONTACT),
} as const;

/** False until Supabase keys are set: the app then runs fully local (no account, no sync). */
export const isBackendConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
