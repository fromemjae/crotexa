import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "expo-router";
import { Pressable, View } from "react-native";

import { db, getMeta, setMeta } from "@/data/local/db";
import { byokState } from "@/features/byok/byokKey";
import { installEnv } from "@/lib/platform/installEnv";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Card } from "@/ui/Card";
import { IconButton } from "@/ui/IconButton";
import { Check, ChevronRight, X } from "@/ui/icons";
import { Text } from "@/ui/Text";

import { useInstall } from "./InstallGuide";

const DISMISSED = "onboarding.dismissed";
type Step = { key: string; title: string; body: string; done: boolean; onPress: () => void };

/**
 * First steps on the dashboard (plan §8.H): install, try the sample, add a file, and optionally your own
 * free AI key. Progress is read from the library itself. Notifications are offered on the
 * lesson screen after the first upload, when they first mean something (PushOptIn).
 */
export function GettingStarted() {
  const router = useRouter();
  const { colors } = useTheme();
  const install = useInstall();
  const byok = byokState.use();
  const env = installEnv();
  const state = useLiveQuery(async () => {
    const [dismissed, subject, uploads, reviews, answers] = await Promise.all([
      getMeta<boolean>(DISMISSED, false),
      db.subjects.orderBy("updated_at").reverse().filter((s) => !s.title.startsWith("Sample:")).first(),
      db.sources.filter((s) => s.file_hash !== null).count(),
      db.flashcard_reviews.count(),
      db.quiz_attempt_answers.count(),
    ]);
    return { dismissed, subject, uploads, studied: reviews + answers > 0 };
  }, []);

  if (!state || state.dismissed) return null;
  const { subject } = state;
  const steps: Step[] = [
    ...(env.inApp || env.platform === "desktop"
      ? []
      : [{ key: "install", title: "Add Cortexa to your Home Screen", body: "Works offline and keeps your library safer.", done: env.standalone, onPress: () => void install.start() }]),
    { key: "try", title: "Try a short review", body: "A sample subject is ready for you.", done: state.studied, onPress: () => router.push("/review") },
    {
      key: "upload",
      title: "Add your first lecture file",
      body: "PDF, Word, slides or a photo of your notes.",
      done: state.uploads > 0,
      onPress: () => (subject ? router.push({ pathname: "/subject/[id]/upload", params: { id: subject.id } }) : router.push("/subjects")),
    },
    { key: "key", title: "Optional: add your own free AI key", body: "Makes more reviewers a day than the shared limit.", done: byok.hasKey === true, onPress: () => router.push("/settings") },
  ];
  const required = steps.filter((s) => s.key !== "key");
  if (required.every((s) => s.done)) return null; // the optional step alone doesn't keep the card up
  const done = steps.filter((s) => s.done).length;

  return (
    <Card className="p-5 pb-2">
      <View className="flex-row items-center justify-between">
        <View className="gap-0.5">
          <Text variant="heading">Getting started</Text>
          <Text variant="caption" tone="muted">
            {done} of {steps.length} done
          </Text>
        </View>
        <IconButton icon={X} label="Hide getting started" tone="muted" onPress={() => void setMeta(DISMISSED, true)} />
      </View>
      <View className="mt-2">
        {steps.map((s, i) => (
          <Pressable
            key={s.key}
            role="button"
            accessibilityLabel={s.done ? `${s.title}, done` : undefined}
            disabled={s.done}
            onPress={s.onPress}
            className={`min-h-field flex-row items-center gap-3 py-3 ${i ? "border-t border-hairline" : ""}`}
          >
            <View className={`h-6 w-6 items-center justify-center rounded-full border ${s.done ? "border-success" : "border-hairline"}`}>
              {s.done ? <Check size={icons.sm} color={colors.success} strokeWidth={icons.strokeBold} /> : null}
            </View>
            <View className="flex-1 gap-0.5">
              <Text variant="label" tone={s.done ? "muted" : "ink"}>
                {s.title}
              </Text>
              {s.done ? null : (
                <Text variant="caption" tone="muted">
                  {s.body}
                </Text>
              )}
            </View>
            {s.done ? null : <ChevronRight size={icons.md} color={colors.faint} strokeWidth={icons.stroke} />}
          </Pressable>
        ))}
      </View>
      {install.guide}
    </Card>
  );
}
