import { useRouter } from "expo-router";
import { View } from "react-native";

import { WeekBars } from "@/features/progress/charts/WeekBars";
import { MasteryMeter } from "@/features/progress/MasteryMeter";
import { useOverview } from "@/features/progress/useStats";
import { PageHeader } from "@/features/shell/PageHeader";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { Card, PressableCard } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { ChevronRight, Flame, Play } from "@/ui/icons";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

/** Progress (plan §8.F, §10): streak, today's load, activity and mastery per subject. All on-device. */
export default function ProgressScreen() {
  const o = useOverview();
  const router = useRouter();
  const { colors } = useTheme();

  return (
    <Screen>
      <PageHeader title="Progress" description="Worked out on this device from your reviews and quiz answers." />
      {!o ? null : (
        <View className="gap-4">
          <View className="flex-row gap-3">
            <Card className="flex-1 gap-1 p-4">
              <View className="flex-row items-center gap-1.5">
                <Flame size={icons.sm} color={o.streak ? colors.accent : colors.faint} strokeWidth={icons.stroke} />
                <Text variant="meta" tone="muted">
                  Streak
                </Text>
              </View>
              <Text variant="metric" accessibilityLabel={`${o.streak} day streak`}>
                {o.streak}
              </Text>
              <Text variant="caption" tone="muted">
                {o.streak === 1 ? "day" : "days"} in a row
              </Text>
            </Card>
            <Card className="flex-1 gap-1 p-4">
              <Text variant="meta" tone="muted">
                Due today
              </Text>
              <Text variant="metric" accessibilityLabel={`${o.dueToday} cards due today`}>
                {o.dueToday}
              </Text>
              <Text variant="caption" tone="muted">
                {o.reviewsToday} reviewed so far
              </Text>
            </Card>
          </View>
          {o.dueToday ? <Button label="Start review" icon={Play} onPress={() => router.push("/review")} /> : null}

          <Card className="gap-3 p-5">
            <Text variant="heading">This week</Text>
            <WeekBars days={o.week} />
          </Card>

          <View className="mt-4 gap-3">
            <Text variant="title">Mastery by subject</Text>
            {o.subjects.length === 0 ? (
              <EmptyState title="No subjects yet" body="Create a subject and add a lesson to start tracking mastery." />
            ) : (
              o.subjects.map(({ subject, mastery, due }) => (
                <PressableCard
                  key={subject.id}
                  onPress={() => router.push({ pathname: "/subject/[id]", params: { id: subject.id } })}
                  className="flex-row items-center gap-4 px-4 py-4"
                >
                  <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: subject.color_hex }} />
                  <View className="flex-1 gap-2">
                    <View className="flex-row items-baseline justify-between gap-2">
                      <Text variant="label" numberOfLines={1} className="flex-1">
                        {subject.title}
                      </Text>
                      <Text variant="meta" tone="muted">
                        {due} due
                      </Text>
                    </View>
                    <MasteryMeter value={mastery} compact />
                  </View>
                  <ChevronRight size={icons.md} color={colors.faint} strokeWidth={icons.stroke} />
                </PressableCard>
              ))
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}
