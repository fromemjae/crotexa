import { useRouter } from "expo-router";
import { View } from "react-native";

import type { Lesson } from "@/data/types";
import { enqueueGeneration } from "@/features/generation/generate";
import { generationProgress } from "@/features/generation/jobs";
import { useAiAvailability } from "@/features/generation/useAiAvailability";
import { Banner } from "@/ui/Banner";
import { Check, CloudOff, RefreshCw, TriangleAlert } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { Text } from "@/ui/Text";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";

const STEPS = [
  { key: "read", label: "Read your file on this phone" },
  { key: "reviewer", label: "Write the reviewer" },
  { key: "items", label: "Make cards and questions, check every quote" },
] as const;

/** Honest generation state for one lesson (plan §4): progress, queued, basic or failed. */
export function GenerationPanel({ lesson, hasSource }: { lesson: Lesson; hasSource: boolean }) {
  const progress = generationProgress.use()[lesson.id];
  const ai = useAiAvailability();
  const { colors } = useTheme();
  const router = useRouter();
  const canGenerate = hasSource && (ai === "ready" || ai === "offline");

  if (lesson.status === "processing" || progress) {
    const current = progress?.step ?? "reviewer";
    const index = STEPS.findIndex((s) => s.key === current);
    return (
      <View className="gap-4 rounded-lg border border-hairline bg-surface p-5" aria-live="polite">
        <Text variant="heading">Making your reviewer</Text>
        <ProgressBar value={null} label="Generating" />
        <View className="gap-2.5">
          {STEPS.map((s, i) => (
            <View key={s.key} className="flex-row items-center gap-3">
              <View className="h-5 w-5 items-center justify-center">
                {i < index ? <Check size={icons.sm} color={colors.success} strokeWidth={icons.strokeBold} /> : <View className={i === index ? "h-2 w-2 rounded-full bg-accent animate-pulse" : "h-2 w-2 rounded-full bg-hairline"} />}
              </View>
              <Text variant="body" tone={i <= index ? "ink" : "muted"}>
                {s.label}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="caption" tone="muted">
          Keep the app open. This usually takes under a minute; if you leave, it continues next time you open Cortexa.
        </Text>
      </View>
    );
  }

  const retry = canGenerate ? { label: lesson.status === "basic" ? "Generate with AI" : "Try now", onPress: () => void enqueueGeneration(lesson.id) } : undefined;
  if (lesson.status === "queued")
    return <Banner icon={ai === "offline" ? CloudOff : RefreshCw} title="Queued" body={lesson.error_message ?? "Waiting to start."} action={retry} />;
  if (lesson.status === "failed")
    return <Banner icon={TriangleAlert} tone="danger" title="Generation failed" body={lesson.error_message ?? "Something went wrong."} action={retry} />;
  if (lesson.status === "basic" && hasSource)
    return (
      <Banner
        icon={TriangleAlert}
        tone="warning"
        title="Basic mode"
        body={lesson.error_message ?? "Made on your phone without AI. You can upgrade this lesson later."}
        action={
          canGenerate
            ? { label: "Upgrade with AI", onPress: () => void enqueueGeneration(lesson.id) }
            : { label: "Add my own free key", onPress: () => router.push("/settings") }
        }
      />
    );
  return null;
}
