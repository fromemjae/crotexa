/**
 * Web push settings (plan §3, §8.D). Imported by the Cloudflare Worker's push sender too, so
 * this file must stay dependency-free (no imports).
 */
export const PUSH = {
  /** Workers Free allows 50 outgoing requests per run: 20 students × 2 phones, plus two database
   *  calls. The cron runs every 5 minutes and late reminders go out in the next run. */
  maxUsersPerRun: 20,
  maxDevicesPerUserPerRun: 2,
  /** Subscriptions kept per student (newest first). */
  maxDevicesPerUser: 5,
  /** A reminder is skipped if it couldn't be sent within this long after its time. */
  reminderWindowMinutes: 180,
  /** How long the push service keeps an undelivered push (phone off). */
  ttlSeconds: 6 * 3600,
  sendTimeoutMs: 10_000,
  /** The only hosts the sender will contact: endpoints come from users, so anything else could
   *  make the Worker call arbitrary servers. */
  allowedHosts: ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com"],
  allowedHostSuffixes: [".push.apple.com", ".notify.windows.com"],
  /** Reminder times offered in Settings ("HH:MM", local time). */
  reminderTimes: ["07:00", "12:00", "17:00", "20:00"],
  defaultReminderTime: "20:00",
} as const;
