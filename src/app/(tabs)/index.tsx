import { Link, useRouter } from "expo-router";
import { Play, Plus } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { GettingStarted } from "@/features/onboarding/GettingStarted";
import { StatusBanners } from "@/features/shell/StatusBanners";
import { SyncBadge } from "@/features/shell/SyncBadge";
import { SubjectCard } from "@/features/subjects/SubjectCard";
import { SubjectFormSheet } from "@/features/subjects/SubjectFormSheet";
import { useDueCount, useSubjectSummaries } from "@/features/subjects/useSubjects";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function TodayScreen() {
  const subjects = useSubjectSummaries();
  const due = useDueCount();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const recent = subjects?.slice(0, 3) ?? [];
  const dateLabel = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <Screen>
      <View className="flex-row items-center justify-between pb-2 pt-5">
        <Text variant="meta" tone="muted">
          {dateLabel}
        </Text>
        <SyncBadge />
      </View>
      <Text variant="display" className="mt-2">
        {greeting()}.
      </Text>

      <View className="mt-6 gap-4">
        <StatusBanners />

        <Card className="flex-row flex-wrap items-end justify-between gap-3 p-5">
          <View className="gap-1">
            <Text variant="meta" tone="muted">
              Cards due today
            </Text>
            <Text
              variant="display"
              className="text-[56px] leading-[60px]"
              style={{ fontVariant: ["tabular-nums"] }}
              accessibilityLabel={`${due ?? 0} cards due today`}
            >
              {due ?? "–"}
            </Text>
          </View>
          {due ? (
            <Button label="Start review" icon={Play} onPress={() => router.push("/review")} />
          ) : (
            <Text variant="caption" tone="muted" className="max-w-[160px] text-right">
              {due === 0 ? "All caught up. New cards arrive with each lesson." : ""}
            </Text>
          )}
        </Card>

        <GettingStarted />
      </View>

      <View className="mt-10 flex-row items-end justify-between">
        <Text variant="title">Your subjects</Text>
        {subjects && subjects.length > 3 ? (
          <Link href="/subjects" className="py-2.5">
            <Text variant="label" tone="accent">
              See all {subjects.length}
            </Text>
          </Link>
        ) : null}
      </View>

      <View className="mt-4 gap-3">
        {subjects && subjects.length === 0 ? (
          <EmptyState
            title="Start with a subject"
            body="A subject is a folder for one course. Lessons, reviewers and cards live inside it."
            action={<Button label="Create subject" icon={Plus} onPress={() => setCreating(true)} />}
          />
        ) : (
          recent.map((s) => <SubjectCard key={s.id} subject={s} />)
        )}
        {subjects && subjects.length > 0 ? (
          <Button label="New subject" icon={Plus} variant="secondary" onPress={() => setCreating(true)} className="mt-1" />
        ) : null}
      </View>

      <SubjectFormSheet open={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}
