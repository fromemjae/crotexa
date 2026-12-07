import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform, Pressable, View } from "react-native";

import { useReviewSession } from "@/features/review/useReviewSession";
import type { Grade } from "@/study/fsrs";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { EmptyState } from "@/ui/EmptyState";
import { CircleCheck } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";
import { useTheme } from "@/theme/ThemeProvider";

const GRADES: { grade: Grade; label: string; key: string; tone: string }[] = [
  { grade: 1, label: "Again", key: "1", tone: "border-danger/40" },
  { grade: 2, label: "Hard", key: "2", tone: "border-hairline" },
  { grade: 3, label: "Good", key: "3", tone: "border-accent/50" },
  { grade: 4, label: "Easy", key: "4", tone: "border-hairline" },
];

/**
 * Daily review (plan §8.D): FSRS on the phone. Show the question, recall, reveal, then rate
 * how well you remembered. Space reveals; 1–4 rate. Works offline; ratings sync later.
 */
export default function ReviewScreen() {
  const { lesson, subject } = useLocalSearchParams<{ lesson?: string; subject?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const s = useReviewSession({ lessonId: lesson, subjectId: subject });
  const total = s.done.reviewed + s.remaining;

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (!s.current) return;
      if (!s.revealed && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        s.reveal();
      } else if (s.revealed && ["1", "2", "3", "4"].includes(e.key)) {
        e.preventDefault();
        void s.rate(Number(e.key) as Grade);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s]);

  return (
    <Screen header={<ScreenHeader eyebrow="Review" backLabel="End review" />}>
      {s.queue === null ? null : !s.current ? (
        <View className="gap-6 pt-6">
          {s.done.reviewed ? (
            <View className="gap-3">
              <CircleCheck size={32} color={colors.success} strokeWidth={1.5} />
              <Text variant="display">Done for now.</Text>
              <Text variant="body" tone="muted" className="max-w-measure">
                You reviewed {s.done.reviewed} {s.done.reviewed === 1 ? "card" : "cards"}
                {s.done.again ? `, and ${s.done.again} came back for another try` : ""}. Cortexa will bring each one back just before you&rsquo;re likely to forget it.
              </Text>
            </View>
          ) : (
            <EmptyState title="Nothing due right now" body="New cards appear here after you add a lesson; reviewed cards come back when they're due." />
          )}
          <Button label="Back" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
        </View>
      ) : (
        <View className="gap-5 pt-3">
          <View className="gap-2">
            <ProgressBar value={total ? s.done.reviewed / total : 0} label="Review progress" />
            <Text variant="meta" tone="muted" style={{ fontVariant: ["tabular-nums"] }} aria-live="polite">
              {s.remaining} left
              {s.current.fsrs_state === 0 ? " · new card" : s.current.fsrs_state === 2 ? " · review" : " · learning"}
            </Text>
          </View>

          <Pressable
            role="button"
            accessibilityLabel={s.revealed ? `Answer: ${s.current.back_text}` : `Question: ${s.current.front_text}. Show answer`}
            disabled={s.revealed}
            onPress={s.reveal}
            className="min-h-[340px] justify-center gap-5 rounded-lg border border-hairline bg-surface p-6"
          >
            <Text variant="title" className="text-center" style={{ fontSize: 24, lineHeight: 32 }}>
              {s.current.front_text}
            </Text>
            {s.revealed ? (
              <>
                <View className="h-px w-16 self-center bg-hairline" />
                <Text variant="reading" className="text-center">
                  {s.current.back_text}
                </Text>
              </>
            ) : (
              <Text variant="caption" tone="faint" className="text-center">
                Recall the answer, then tap to check
              </Text>
            )}
          </Pressable>

          {s.revealed ? (
            <View className="gap-2">
              <Text variant="label" tone="muted">
                How well did you remember?
              </Text>
              <View className="flex-row gap-2">
                {GRADES.map((g) => (
                  <Pressable
                    key={g.grade}
                    role="button"
                    accessibilityLabel={`${g.label}${s.intervals ? `, next in ${s.intervals[g.grade]}` : ""}`}
                    disabled={s.busy}
                    onPress={() => void s.rate(g.grade)}
                    className={cn("min-h-[64px] flex-1 items-center justify-center gap-0.5 rounded-md border bg-surface transition-all duration-150 hover:bg-sunken active:scale-[0.97]", g.tone)}
                  >
                    <Text variant="label">{g.label}</Text>
                    <Text variant="meta" tone="muted">
                      {s.intervals?.[g.grade] ?? " "}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Text variant="caption" tone="faint">
                Keys 1–4 rate
              </Text>
            </View>
          ) : (
            <>
              <Button label="Show answer" onPress={s.reveal} />
              <Text variant="caption" tone="faint">
                Space shows the answer
              </Text>
            </>
          )}
        </View>
      )}
    </Screen>
  );
}
