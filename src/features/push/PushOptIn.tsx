import { useLiveQuery } from "dexie-react-hooks";
import { View } from "react-native";

import { PUSH } from "@/config/push";
import { getMeta, setMeta } from "@/data/local/db";
import { useAuth } from "@/features/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Bell } from "@/ui/icons";
import { Text } from "@/ui/Text";

import { setDailyReminder } from "./push";
import { timeLabel } from "./time";
import { usePush } from "./usePush";

const ASKED = "push.asked";

/** Asked once, after the first upload (plan §8.H), in our words before the browser's own prompt. */
export function PushOptIn() {
  const { session } = useAuth();
  const { colors } = useTheme();
  const push = usePush();
  const asked = useLiveQuery(() => getMeta<boolean>(ASKED, false), []);
  if (asked !== false || push.support !== "ready" || push.enabled !== false) return null;
  return (
    <Card className="gap-4 p-5">
      <View className="flex-row gap-3">
        <Bell size={icons.md} color={colors.accent} strokeWidth={icons.stroke} />
        <View className="flex-1 gap-1">
          <Text variant="label">Want a reminder to review?</Text>
          <Text variant="caption" tone="muted">
            One notification a day at {timeLabel(PUSH.defaultReminderTime)}, only when cards are due, and one when a waiting reviewer can be
            finished. Change it in Settings.
          </Text>
        </View>
      </View>
      {push.error ? (
        <Text variant="caption" tone="danger" role="alert">
          {push.error}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        <Button
          label="Turn on reminders"
          loading={push.busy}
          onPress={async () => {
            if (!(await push.toggle(true))) return;
            if (session) await setDailyReminder(session.user.id, PUSH.defaultReminderTime);
            await setMeta(ASKED, true);
          }}
        />
        <Button label="Not now" variant="ghost" onPress={() => void setMeta(ASKED, true)} />
      </View>
    </Card>
  );
}
