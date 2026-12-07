import { useLiveQuery } from "dexie-react-hooks";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Pencil, Trash2 } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { db } from "@/data/local/db";
import { deleteLesson } from "@/data/repos/lessons";
import { LessonFormSheet } from "@/features/lessons/LessonFormSheet";
import { LESSON_STATUS } from "@/features/lessons/lessonStatus";
import { Card } from "@/ui/Card";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { StatusBadge } from "@/ui/StatusBadge";
import { Text } from "@/ui/Text";

/**
 * Lesson overview. Phase 1 shows its contents and key terms; the sanitised reviewer reader,
 * flashcard deck and uploads arrive in Phase 2.
 */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const data = useLiveQuery(async () => {
    if (!id) return null;
    const lesson = await db.lessons.get(id);
    if (!lesson) return null;
    const [subject, reviewer, cards, questions, sources] = await Promise.all([
      db.subjects.get(lesson.subject_id),
      db.reviewers.where("lesson_id").equals(id).first(),
      db.flashcards.where("lesson_id").equals(id).count(),
      db.questions.where("lesson_id").equals(id).count(),
      db.sources.where("lesson_id").equals(id).count(),
    ]);
    return { lesson, subject, reviewer, cards, questions, sources };
  }, [id]);

  if (data === null) {
    return (
      <Screen header={<ScreenHeader />}>
        <View className="pt-6">
          <EmptyState title="Lesson not found" body="It may have been deleted on another device." />
        </View>
      </Screen>
    );
  }
  if (!data) return <Screen header={<ScreenHeader />}>{null}</Screen>;

  const { lesson, subject, reviewer, cards, questions, sources } = data;
  const status = LESSON_STATUS[lesson.status];
  const stats = [
    { label: sources === 1 ? "Source" : "Sources", value: sources },
    { label: cards === 1 ? "Card" : "Cards", value: cards },
    { label: questions === 1 ? "Question" : "Questions", value: questions },
  ];

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow={subject?.title}
          backLabel={subject ? `Back to ${subject.title}` : "Back"}
          actions={
            <>
              <IconButton icon={Pencil} label="Rename lesson" onPress={() => setRenaming(true)} />
              <IconButton icon={Trash2} label="Delete lesson" tone="muted" onPress={() => setConfirmDelete(true)} />
            </>
          }
        />
      }
    >
      <View className="gap-3 pb-6 pt-4">
        <StatusBadge label={status.label} tone={status.tone} />
        <Text variant="display">{lesson.title}</Text>
      </View>

      <View className="flex-row gap-3">
        {stats.map((s) => (
          <Card key={s.label} className="flex-1 gap-1 p-4" accessibilityLabel={`${s.value} ${s.label}`}>
            <Text variant="title" style={{ fontVariant: ["tabular-nums"] }}>
              {s.value}
            </Text>
            <Text variant="meta" tone="muted">
              {s.label}
            </Text>
          </Card>
        ))}
      </View>

      <View className="mt-10 gap-4">
        <Text variant="heading">Key terms</Text>
        {reviewer && reviewer.key_terms_json.length > 0 ? (
          <View className="border-t border-hairline">
            {reviewer.key_terms_json.map((t) => (
              <View key={t.term} className="gap-1 border-b border-hairline py-4">
                <Text variant="reading" className="font-serif-medium">
                  {t.term}
                </Text>
                <Text variant="body" tone="muted" className="max-w-measure">
                  {t.definition}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <EmptyState
            title="No reviewer yet"
            body="Once you add a file, Cortexa builds a reviewer with key terms, cards and questions from it."
          />
        )}
      </View>

      <LessonFormSheet open={renaming} onClose={() => setRenaming(false)} subjectId={lesson.subject_id} lesson={lesson} />
      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete "${lesson.title}"?`}
        description="Its sources, reviewer, cards, questions and their history go with it, on every device."
        confirmLabel="Delete lesson"
        onConfirm={async () => {
          await deleteLesson(lesson.id);
          router.back();
        }}
      />
    </Screen>
  );
}
