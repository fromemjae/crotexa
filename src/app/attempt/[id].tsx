import { useLiveQuery } from "dexie-react-hooks";
import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";

import { db } from "@/data/local/db";
import type { QuizMode } from "@/data/types";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Check, CircleX, FileText, RotateCcw, Target } from "@/ui/icons";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

const MODE_TITLE: Record<QuizMode, string> = {
  lesson_instant: "Lesson quiz",
  lesson_exam: "Lesson exam",
  subject_exam: "Cumulative exam",
  weak_topics: "Weak topics practice",
};

/** Post-quiz review (plan §8.E): score, then every question with the answer and its source. */
export default function AttemptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const data = useLiveQuery(async () => {
    if (!id) return null;
    const attempt = await db.quiz_attempts.get(id);
    if (!attempt) return null;
    const answers = await db.quiz_attempt_answers.where("attempt_id").equals(id).toArray();
    const questions = await db.questions.bulkGet(answers.map((a) => a.question_id));
    const subject = await db.subjects.get(attempt.subject_id);
    return { attempt, subject, rows: answers.map((a, i) => ({ a, q: questions[i] })).sort((x, y) => x.a.created_at.localeCompare(y.a.created_at)) };
  }, [id]);

  if (data === null)
    return (
      <Screen header={<ScreenHeader eyebrow="Results" />}>
        <View className="pt-6">
          <EmptyState title="Results not found" body="This attempt may have been deleted." />
        </View>
      </Screen>
    );
  if (!data) return <Screen header={<ScreenHeader eyebrow="Results" />}>{null}</Screen>;

  const { attempt, rows, subject } = data;
  const total = attempt.total_questions || rows.length;
  const score = rows.filter((r) => r.a.is_correct).length;
  const pct = total ? Math.round((score / total) * 100) : 0;
  const unanswered = Math.max(0, total - rows.filter((r) => r.a.answer).length);
  const missedSubtopics = [...new Set(rows.filter((r) => !r.a.is_correct && r.q?.subtopic).map((r) => r.q!.subtopic!))];
  const retake = () =>
    router.replace({
      pathname: "/quiz",
      params: attempt.lesson_id && attempt.mode !== "subject_exam"
        ? { lesson: attempt.lesson_id, mode: attempt.mode, count: String(total) }
        : { subject: attempt.subject_id, mode: attempt.mode, count: String(total) },
    });

  return (
    <Screen header={<ScreenHeader eyebrow={MODE_TITLE[attempt.mode]} backLabel="Done" />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="meta" tone="muted">
          {subject?.title}
          {attempt.completed_at ? ` · ${new Date(attempt.completed_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : " · not finished"}
        </Text>
        <View className="flex-row items-end gap-3">
          <Text variant="metric-lg" role="heading" aria-level={1} accessibilityLabel={`Score ${pct} percent`}>
            {pct}%
          </Text>
          <Text variant="body" tone="muted" className="pb-3">
            {score} of {total} correct{unanswered ? ` · ${unanswered} unanswered` : ""}
          </Text>
        </View>
        {missedSubtopics.length ? (
          <Text variant="body" tone="muted" className="max-w-measure">
            Review next: {missedSubtopics.join(", ")}.
          </Text>
        ) : null}
      </View>

      <View className="flex-row flex-wrap gap-3 pb-8">
        <Button label="Retake" icon={RotateCcw} variant="secondary" onPress={retake} />
        {missedSubtopics.length ? (
          <Button
            label="Practice weak topics"
            icon={Target}
            variant="secondary"
            onPress={() => router.replace({ pathname: "/quiz", params: { subject: attempt.subject_id, mode: "weak_topics", count: "10" } })}
          />
        ) : null}
      </View>

      <Text variant="heading" className="pb-3">
        Review your answers
      </Text>
      <View className="gap-3">
        {rows.map(({ a, q }, i) =>
          q ? (
            <Card key={a.id} className="gap-2.5 p-4">
              <View className="flex-row items-center gap-2">
                {a.is_correct ? <Check size={icons.sm} color={colors.success} strokeWidth={icons.strokeBold} /> : <CircleX size={icons.sm} color={colors.danger} strokeWidth={icons.stroke} />}
                <Text variant="meta" tone={a.is_correct ? "success" : "danger"}>
                  {String(i + 1).padStart(2, "0")} · {a.is_correct ? "Correct" : a.answer ? "Incorrect" : "Unanswered"}
                </Text>
              </View>
              <Text variant="reading">{q.prompt}</Text>
              {!a.is_correct ? (
                <Text variant="body">
                  <Text variant="label" tone="muted">
                    Your answer:{" "}
                  </Text>
                  {a.answer ?? "–"}
                </Text>
              ) : null}
              <Text variant="body">
                <Text variant="label" tone="success">
                  Answer:{" "}
                </Text>
                {q.correct_answer}
              </Text>
              {q.explanation ? (
                <Text variant="body" tone="muted" className="max-w-measure">
                  {q.explanation}
                </Text>
              ) : null}
              {q.source_chunk_id ? (
                <Button
                  label="View in source"
                  icon={FileText}
                  variant="ghost"
                  className="-ml-4 self-start"
                  onPress={() => router.push({ pathname: "/lesson/[id]/source", params: { id: q.lesson_id, chunk: q.source_chunk_id!, question: q.id } })}
                />
              ) : null}
            </Card>
          ) : null,
        )}
      </View>
    </Screen>
  );
}
