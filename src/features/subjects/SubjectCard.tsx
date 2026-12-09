import { Link } from "expo-router";
import { ChevronRight } from "@/ui/icons";
import { View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { PressableCard } from "@/ui/Card";
import { Text } from "@/ui/Text";

import type { SubjectSummary } from "./useSubjects";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A subject folder: colour spine on the left edge, title, counts. */
export function SubjectCard({ subject }: { subject: SubjectSummary }) {
  const { colors } = useTheme();
  const meta = [plural(subject.lessonCount, "lesson", "lessons"), plural(subject.cardCount, "card", "cards")].join(" · ");
  return (
    <Link href={{ pathname: "/subject/[id]", params: { id: subject.id } }} asChild>
      <PressableCard
        className="flex-row items-stretch overflow-hidden"
      >
        <View className="w-1.5" style={{ backgroundColor: subject.color_hex }} />
        <View className="flex-1 gap-1.5 px-4 py-4">
          <Text variant="heading" numberOfLines={2}>
            {subject.title}
          </Text>
          <View className="flex-row items-center gap-3">
            <Text variant="meta" tone="muted">
              {meta}
            </Text>
            {subject.dueCount > 0 ? (
              <Text variant="meta" tone="accent">
                {subject.dueCount} due
              </Text>
            ) : null}
          </View>
        </View>
        <View className="justify-center pr-3">
          <ChevronRight size={icons.md} color={colors.faint} strokeWidth={icons.stroke} />
        </View>
      </PressableCard>
    </Link>
  );
}
