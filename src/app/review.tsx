import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Platform, Pressable, View } from "react-native";

import { useReviewSession } from "@/features/review/useReviewSession";
import type { Grade } from "@/study/fsrs";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { CircleCheck, RotateCcw } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { onControl } from "@/ui/radioKeys";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";

/** FSRS grades behind the two buttons: "Good" and "Again". */
const KNOWN: Grade = 3;
const AGAIN: Grade = 1;

/**
 * Daily review (plan §8.D): FSRS on the phone. Show the question, reveal the answer, move on. Nobody
 * is asked to grade themselves: "Next card" schedules the card as known, "Study again" brings it
 * back soon. Space or Enter does the main action. Works offline; reviews sync later.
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
      if ((e.key !== " " && e.key !== "Enter") || e.repeat || !s.current || onControl(e.target)) return;
      e.preventDefault();
      if (s.revealed) void s.rate(KNOWN);
      else s.reveal();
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
              <CircleCheck size={icons.lg} color={colors.success} strokeWidth={icons.stroke} />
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
            <Text variant="meta" className="tabular-nums" tone="muted" aria-live="polite">
              {s.remaining} left
              {s.current.fsrs_state === 0 ? " · new card" : s.current.fsrs_state === 2 ? " · review" : " · learning"}
            </Text>
          </View>

          {/* Tapping the card is a shortcut; the button below is the control for keyboards and screen readers. */}
          <Pressable
            tabIndex={-1}
            disabled={s.revealed}
            onPress={s.reveal}
            className="min-h-[340px] justify-center gap-5 rounded-lg border border-outline bg-surface p-6"
          >
            <Text variant="title" className="text-center">
              {s.current.front_text}
            </Text>
            <View aria-live="polite" className="gap-5">
              {s.revealed ? (
                <>
                  <View className="h-px w-16 self-center bg-outline" />
                  <Text variant="reading" className="text-center">
                    {s.current.back_text}
                  </Text>
                </>
              ) : null}
            </View>
          </Pressable>

          <View className="gap-3">
            {/* One button that changes its label, so keyboard focus stays put from card to card.
                Never disabled: that would drop the focus, and `rate` ignores a second press while saving. */}
            <Button label={s.revealed ? "Next card" : "Show answer"} onPress={() => (s.revealed ? void s.rate(KNOWN) : s.reveal())} />
            {s.revealed ? <Button label="Study again" icon={RotateCcw} variant="secondary" onPress={() => void s.rate(AGAIN)} /> : null}
            <Text variant="caption" tone="muted">
              {s.revealed
                ? `Next card brings this one back${s.nextIn ? ` in ${s.nextIn}` : " later"}. Study again repeats it soon.`
                : "Think of the answer first, then check it."}
            </Text>
          </View>
        </View>
      )}
    </Screen>
  );
}
