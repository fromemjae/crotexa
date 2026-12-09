import { useLocalSearchParams, useRouter } from "expo-router";
import { FileUp, Pencil, Plus, Trash2 } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { subjectColorName } from "@/config/subjectColors";
import { deleteSubject } from "@/data/repos/subjects";
import { LessonFormSheet } from "@/features/lessons/LessonFormSheet";
import { LessonRow } from "@/features/lessons/LessonRow";
import { SubjectStudyPanel } from "@/features/progress/SubjectStudyPanel";
import { SubjectFormSheet } from "@/features/subjects/SubjectFormSheet";
import { useLessons, useSubject } from "@/features/subjects/useSubjects";
import { Button } from "@/ui/Button";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

export default function SubjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const subject = useSubject(id);
  const lessons = useLessons(id);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (subject === null) {
    return (
      <Screen header={<ScreenHeader />}>
        <View className="pt-6">
          <EmptyState title="Subject not found" body="It may have been deleted on another device." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow="Subject"
          title={subject?.title}
          actions={
            subject ? (
              <>
                <IconButton icon={Pencil} label="Edit subject" onPress={() => setEditing(true)} />
                <IconButton icon={Trash2} label="Delete subject" tone="muted" onPress={() => setConfirmDelete(true)} />
              </>
            ) : null
          }
        />
      }
    >
      {subject ? (
        <>
          <View className="gap-3 pb-6 pt-4">
            <View className="flex-row items-center gap-2">
              <View className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: subject.color_hex }} />
              <Text variant="meta" tone="muted">
                {subjectColorName(subject.color_hex)} folder
              </Text>
            </View>
            <Text variant="display">{subject.title}</Text>
          </View>

          <SubjectStudyPanel subjectId={subject.id} />

          <View className="flex-row items-center justify-between border-b border-hairline pb-3">
            <Text variant="heading">Lessons</Text>
            <View className="-mr-3 flex-row">
              <Button label="Blank" icon={Plus} variant="ghost" onPress={() => setAdding(true)} accessibilityLabel="Add a blank lesson" />
              <Button
                label="Add lesson"
                icon={FileUp}
                variant="ghost"
                onPress={() => router.push({ pathname: "/subject/[id]/upload", params: { id: subject.id } })}
              />
            </View>
          </View>

          {lessons?.length === 0 ? (
            <View className="pt-5">
              <EmptyState
                title="No lessons yet"
                body="Add a PDF, Word file, slides, a photo of your notes, or a link. Cortexa turns it into a lesson."
                action={
                  <Button
                    label="Add lesson"
                    icon={FileUp}
                    onPress={() => router.push({ pathname: "/subject/[id]/upload", params: { id: subject.id } })}
                  />
                }
              />
            </View>
          ) : (
            lessons?.map((l, i) => <LessonRow key={l.id} lesson={l} index={i} />)
          )}

          <SubjectFormSheet open={editing} onClose={() => setEditing(false)} subject={subject} />
          <LessonFormSheet open={adding} onClose={() => setAdding(false)} subjectId={subject.id} />
          <ConfirmSheet
            open={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            title={`Delete "${subject.title}"?`}
            description="This removes the subject with all its lessons, reviewers, cards, questions and quiz history, on every device. It can't be undone."
            confirmLabel="Delete subject"
            onConfirm={async () => {
              await deleteSubject(subject.id);
              router.back();
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}
