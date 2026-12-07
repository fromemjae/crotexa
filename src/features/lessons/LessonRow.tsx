import { Link } from "expo-router";
import { Pressable, View } from "react-native";

import { StatusBadge } from "@/ui/StatusBadge";
import { Text } from "@/ui/Text";

import type { LessonSummary } from "../subjects/useSubjects";
import { LESSON_STATUS } from "./lessonStatus";

/** One lesson in a subject: numbered like a syllabus, title, counts and status. */
export function LessonRow({ lesson, index }: { lesson: LessonSummary; index: number }) {
  const status = LESSON_STATUS[lesson.status];
  const meta = `${lesson.cardCount} ${lesson.cardCount === 1 ? "card" : "cards"} · ${lesson.questionCount} ${
    lesson.questionCount === 1 ? "question" : "questions"
  }`;
  return (
    <Link href={{ pathname: "/lesson/[id]", params: { id: lesson.id } }} asChild>
      <Pressable
        role="link"
        accessibilityLabel={`Lesson ${index + 1}: ${lesson.title}. ${status.label}. ${meta}`}
        className="min-h-[64px] flex-row items-center gap-4 border-b border-hairline py-3.5 transition-colors duration-150 hover:bg-sunken/60 active:bg-sunken"
      >
        <Text variant="meta" tone="faint" className="w-6 text-right">
          {String(index + 1).padStart(2, "0")}
        </Text>
        <View className="flex-1 gap-1">
          <Text variant="body" className="font-sans-medium" numberOfLines={2}>
            {lesson.title}
          </Text>
          <Text variant="caption" tone="muted">
            {meta}
          </Text>
        </View>
        <StatusBadge label={status.label} tone={status.tone} />
      </Pressable>
    </Link>
  );
}
