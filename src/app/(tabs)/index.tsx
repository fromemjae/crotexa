import { Link, useRouter, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";

import { GettingStarted } from "@/features/onboarding/GettingStarted";
import { WeekBars } from "@/features/progress/charts/WeekBars";
import { MasteryMeter } from "@/features/progress/MasteryMeter";
import { formatPct } from "@/features/progress/stats";
import { useOverview } from "@/features/progress/useStats";
import { PageHeader } from "@/features/shell/PageHeader";
import { StatusBanners } from "@/features/shell/StatusBanners";
import { SyncBadge } from "@/features/shell/SyncBadge";
import { SubjectFormSheet } from "@/features/subjects/SubjectFormSheet";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { EmptyState } from "@/ui/EmptyState";
import { ChevronRight, Play, Plus } from "@/ui/icons";
import { Metric } from "@/ui/Metric";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

const MAX_ROWS = 5;

/** A block of the grid: a heavy rule, a heading, then its content. */
function Section({ title, action, children, className }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <View className={cn("border-t border-ink", className)}>
      <View className="min-h-field flex-row items-center justify-between gap-3">
        <Text variant="heading">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function RowLink({ href, children }: { href: Href; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Link href={href} asChild>
      <Pressable role="link" className="min-h-row flex-row items-center gap-4 border-t border-hairline py-3 transition-colors duration-fast hover:bg-hover active:bg-pressed">
        {children}
        <ChevronRight size={icons.md} color={colors.faint} strokeWidth={icons.stroke} />
      </Pressable>
    </Link>
  );
}

/** Dashboard: what to do now, how the week is going, what needs work, every subject. All on-device. */
export default function DashboardScreen() {
  const o = useOverview();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const today = o?.week.at(-1);
  const subjects = o?.subjects ?? [];

  return (
    <Screen wide>
      <PageHeader title="Dashboard" eyebrow={new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} aside={<SyncBadge />} />

      <View className="gap-section">
        <StatusBanners />

        <View className="gap-6 lg:flex-row">
          <Metric lead label="Cards due today" value={o?.dueToday} className="lg:flex-1">
            <View className="min-h-touch justify-center pt-2">
              {o?.dueToday ? (
                <Button label="Start review" icon={Play} className="self-start" onPress={() => router.push("/review")} />
              ) : (
                <Text variant="caption" tone="muted">
                  {o ? "All caught up. New cards arrive with each lesson." : " "}
                </Text>
              )}
            </View>
          </Metric>
          <View className="flex-row gap-4 lg:flex-1 lg:gap-6">
            <Metric label="Day streak" value={o?.streak} className="flex-1" />
            <Metric label="Reviewed today" value={o?.reviewsToday} className="flex-1" />
            <Metric label="Answered today" value={today?.answers} className="flex-1" />
          </View>
        </View>

        <GettingStarted />

        <View className="gap-section lg:flex-row lg:gap-6">
          <Section title="This week" className="lg:flex-1">
            <View className="min-h-40 pt-2">{o ? <WeekBars days={o.week} /> : null}</View>
          </Section>
          <Section title="Weakest topics" className="lg:flex-1">
            {o?.weak.length ? (
              o.weak.slice(0, MAX_ROWS).map((w) => (
                <RowLink key={`${w.lessonId}:${w.subtopic}`} href={{ pathname: "/lesson/[id]", params: { id: w.lessonId } }}>
                  <View className="flex-1 gap-0.5">
                    <Text variant="label" numberOfLines={1}>
                      {w.subtopic}
                    </Text>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {w.lessonTitle}
                    </Text>
                  </View>
                  <Text variant="label" className="tabular-nums">
                    {formatPct(w.accuracy)}
                  </Text>
                </RowLink>
              ))
            ) : (
              <Text variant="body" tone="muted" className="max-w-measure border-t border-hairline pt-4">
                {o ? "Nothing weak so far. Topics show up here after a few quiz answers." : " "}
              </Text>
            )}
          </Section>
        </View>

        <Section
          title="Your subjects"
          action={subjects.length ? <Button label="New subject" icon={Plus} variant="ghost" className="-mr-4" onPress={() => setCreating(true)} /> : undefined}
        >
          {o && !subjects.length ? (
            <EmptyState
              title="Start with a subject"
              body="A subject is a folder for one course. Lessons, reviewers and cards live inside it."
              action={<Button label="Create subject" icon={Plus} onPress={() => setCreating(true)} />}
            />
          ) : (
            subjects.slice(0, MAX_ROWS).map(({ subject, mastery, due }) => (
              <RowLink key={subject.id} href={{ pathname: "/subject/[id]", params: { id: subject.id } }}>
                <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: subject.color_hex }} />
                <View className="flex-1 gap-2 md:flex-row md:items-center md:gap-6">
                  <View className="flex-row items-baseline gap-3 md:flex-1">
                    <Text variant="label" numberOfLines={1} className="flex-1">
                      {subject.title}
                    </Text>
                    <Text variant="meta" tone={due ? "accent" : "muted"} className="tabular-nums">
                      {due} due
                    </Text>
                  </View>
                  <View className="md:flex-1">
                    <MasteryMeter value={mastery} compact />
                  </View>
                </View>
              </RowLink>
            ))
          )}
          {subjects.length > MAX_ROWS ? (
            <Button label={`See all ${subjects.length} subjects`} variant="ghost" className="-ml-4 mt-2 self-start" onPress={() => router.navigate("/subjects")} />
          ) : null}
        </Section>
      </View>

      <SubjectFormSheet open={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}
