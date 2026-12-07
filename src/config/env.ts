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
} as const;

/** False until Supabase keys are set: the app then runs fully local (no account, no sync). */
export const isBackendConfigured = Boolean(env.supabaseUrl && env.supabaseAnonKey);
