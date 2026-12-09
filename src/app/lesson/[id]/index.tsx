import { Link, useLocalSearchParams, useRouter, type Href } from "expo-router";
import type { ComponentType } from "react";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { deleteLesson } from "@/data/repos/lessons";
import { GenerationPanel } from "@/features/lessons/GenerationPanel";
import { LessonFormSheet } from "@/features/lessons/LessonFormSheet";
import { LESSON_STATUS } from "@/features/lessons/lessonStatus";
import { SOURCE_LABEL } from "@/features/lessons/sourceLabel";
import { useLessonData } from "@/features/lessons/useLessonData";
import { MasteryMeter } from "@/features/progress/MasteryMeter";
import { useSubjectStats } from "@/features/progress/useStats";
import { PushOptIn } from "@/features/push/PushOptIn";
import { markReadySeen } from "@/features/push/push";
import { QuizSetupSheet } from "@/features/quiz/QuizSetupSheet";
import { ShareLessonSheet } from "@/features/sharing/ShareLessonSheet";
import { useAuth } from "@/features/auth/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { PressableCard } from "@/ui/Card";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { ChevronRight, FileText, FileUp, Layers, ListChecks, Pencil, Play, Share, Trash2 } from "@/ui/icons";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { StatusBadge } from "@/ui/StatusBadge";
import { Text } from "@/ui/Text";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Lesson hub: generation state, then the three ways to study it. */
export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const data = useLessonData(id);
  const { colors } = useTheme();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const [sharing, setSharing] = useState(false);
  const signedIn = useAuth().state === "signed-in";
  const stats = useSubjectStats(data?.lesson.subject_id);
  const lessonStatus = data?.lesson.status;
  useEffect(() => {
    if (lessonStatus === "ready") void markReadySeen(id);
  }, [id, lessonStatus]);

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
  const words = sources.reduce((n, s) => n + (s.word_count ?? 0), 0);
  const flaggedCards = cards.filter((c) => c.flagged).length;
  const flaggedQuestions = questions.filter((q) => q.flagged).length;
  const quizzable = questions.length - flaggedQuestions;
  const lessonStats = stats?.lessons.find((l) => l.lesson.id === lesson.id);
  const mastery = lessonStats?.mastery.status === "ok" ? lessonStats.mastery.value : null;
  const due = lessonStats?.dueToday ?? 0;

  const rows: { icon: IconType; title: string; meta: string; href: Href; show: boolean }[] = [
    {
      icon: FileText,
      title: "Reviewer",
      meta: reviewer ? `${plural(reviewer.key_terms_json.length, "key term")}${reviewer.edited ? " · edited" : ""}` : sources.length ? "Your source text" : "Empty",
      href: { pathname: "/lesson/[id]/reviewer", params: { id: lesson.id } },
      show: Boolean(reviewer) || sources.length > 0,
    },
    {
      icon: Layers,
      title: "Flashcards",
      meta: `${plural(cards.length, "card")}${flaggedCards ? ` · ${flaggedCards} flagged` : ""}`,
      href: { pathname: "/lesson/[id]/cards", params: { id: lesson.id } },
      show: true,
    },
    {
      icon: ListChecks,
      title: "Questions",
      meta: `${plural(questions.length, "question")}${flaggedQuestions ? ` · ${flaggedQuestions} flagged` : ""}`,
      href: { pathname: "/lesson/[id]/questions", params: { id: lesson.id } },
      show: questions.length > 0,
    },
  ];

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow={subject?.title}
          title={lesson.title}
          backLabel={subject ? `Back to ${subject.title}` : "Back"}
          actions={
            <>
              {signedIn && (reviewer || cards.length || questions.length) ? <IconButton icon={Share} label="Share lesson" onPress={() => setSharing(true)} /> : null}
              <IconButton icon={Pencil} label="Rename lesson" onPress={() => setRenaming(true)} />
              <IconButton icon={Trash2} label="Delete lesson" tone="muted" onPress={() => setConfirmDelete(true)} />
            </>
          }
        />
      }
    >
      <View className="gap-3 pb-6 pt-4">
        <StatusBadge label={status.label} tone={status.tone} pulse={lesson.status === "processing"} />
        <Text variant="display">{lesson.title}</Text>
        {sources.length ? (
          <Text variant="meta" tone="muted">
            {[...new Set(sources.map((s) => SOURCE_LABEL[s.source_type]))].join(" + ")} · {words.toLocaleString("en-US")} words
          </Text>
        ) : null}
      </View>

      <View className="gap-6">
        <GenerationPanel lesson={lesson} hasSource={sources.length > 0} />
        {sources.some((s) => s.file_hash) ? <PushOptIn /> : null}

        {cards.length || quizzable ? (
          <View className="gap-4 rounded-lg border border-hairline bg-surface p-5">
            <MasteryMeter value={mastery} />
            <View className="flex-row flex-wrap gap-2">
              {due ? <Button label={`Review ${due}`} icon={Play} onPress={() => router.push({ pathname: "/review", params: { lesson: lesson.id } })} /> : null}
              {quizzable ? <Button label="Quiz" icon={ListChecks} variant={due ? "secondary" : "primary"} onPress={() => setQuizOpen(true)} /> : null}
            </View>
          </View>
        ) : null}

        {sources.length === 0 && cards.length === 0 ? (
          <EmptyState
            title="Nothing to study yet"
            body="Add a file, link or text to this subject to make a reviewer, or write flashcards yourself."
            action={
              subject ? (
                <Button label="Add lesson" icon={FileUp} onPress={() => router.push({ pathname: "/subject/[id]/upload", params: { id: subject.id } })} />
              ) : undefined
            }
          />
        ) : null}

        <View className="gap-3">
          {rows
            .filter((r) => r.show)
            .map((r) => (
              <Link key={r.title} href={r.href} asChild>
                <PressableCard className="min-h-area-sm flex-row items-center gap-4 px-4 py-4">
                  <r.icon size={icons.md} color={colors.accent} strokeWidth={icons.stroke} />
                  <View className="flex-1 gap-0.5">
                    <Text variant="heading">
                      {r.title}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {r.meta}
                    </Text>
                  </View>
                  <ChevronRight size={icons.md} color={colors.faint} strokeWidth={icons.stroke} />
                </PressableCard>
              </Link>
            ))}
        </View>
      </View>

      <QuizSetupSheet open={quizOpen} onClose={() => setQuizOpen(false)} kind="lesson" lessonId={lesson.id} available={quizzable} />
      <ShareLessonSheet open={sharing} onClose={() => setSharing(false)} lesson={lesson} />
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
