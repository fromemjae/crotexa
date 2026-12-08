import { useLiveQuery } from "dexie-react-hooks";

import { PUSH } from "@/config/push";
import { db } from "@/data/local/db";
import { useAuth } from "@/features/auth/AuthProvider";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { Toggle } from "@/ui/Toggle";

import { setDailyReminder, type PushSupport } from "./push";
import { timeLabel } from "./time";
import { usePush } from "./usePush";

const WHY_NOT: Record<Exclude<PushSupport, "ready">, string> = {
  needs_install: "On iPhone, notifications work only in the Home Screen app. Add Cortexa to your Home Screen, open it from there, then come back here.",
  blocked: "Notifications are blocked for Cortexa. Allow them in your phone's or browser's settings, then come back here.",
  signed_out: "Sign in to get reminders: they're sent from your account.",
  unavailable: "Notifications aren't available here. The cards due today are always on the Today screen.",
};

/** Settings → Notifications: this device on/off, and the account's daily reminder time. */
export function NotificationsSection() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const push = usePush();
  const profile = useLiveQuery(async () => (userId ? ((await db.profiles.get(userId)) ?? null) : null), [userId]);
  if (push.support !== "ready")
    return (
      <Text variant="body" tone="muted">
        {WHY_NOT[push.support]}
      </Text>
    );
  const time = profile?.daily_reminder_time?.slice(0, 5) ?? null;
  return (
    <>
      <Toggle
        label="Notifications on this device"
        hint="When a waiting reviewer can be finished, and your daily reminder."
        value={push.enabled === true}
        disabled={push.enabled === null || push.busy}
        onChange={(on) => void push.toggle(on)}
      />
      {push.error ? (
        <Text variant="caption" tone="danger" role="alert">
          {push.error}
        </Text>
      ) : null}
      {push.enabled && userId ? (
        <>
          <Toggle
            label="Daily review reminder"
            hint="Sent only on days with cards due."
            value={time !== null}
            onChange={(on) => void setDailyReminder(userId, on ? PUSH.defaultReminderTime : null)}
          />
          {time !== null ? (
            <SegmentedControl<string>
              label="Reminder time"
              value={time}
              onChange={(t) => void setDailyReminder(userId, t)}
              options={PUSH.reminderTimes.map((t) => ({ value: t, label: timeLabel(t) }))}
            />
          ) : null}
        </>
      ) : null}
    </>
  );
}
