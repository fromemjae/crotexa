import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { QuizSetupSheet } from "@/features/quiz/QuizSetupSheet";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { GraduationCap, Play, Target } from "@/ui/icons";
import { Text } from "@/ui/Text";

import { Heatmap } from "./charts/Heatmap";
import { TrendChart } from "./charts/TrendChart";
import { MasteryMeter } from "./MasteryMeter";
import { formatPct } from "./stats";
import { useSubjectStats } from "./useStats";

/** Subject-level study: mastery, review/exam actions, weak topics, heatmap and score trend. */
export function SubjectStudyPanel({ subjectId }: { subjectId: string }) {
  const stats = useSubjectStats(subjectId);
  const router = useRouter();
  const [examOpen, setExamOpen] = useState(false);
  if (!stats || stats.lessons.length === 0) return null;
  const questionCount = stats.lessons.reduce((n, l) => n + l.questionCount, 0);
  const due = stats.lessons.reduce((n, l) => n + l.dueToday, 0);
  const hasAnswers = stats.answeredQuestionIds.size > 0;

  return (
    <View className="gap-4 pb-8">
      <Card className="gap-4 p-5">
        <MasteryMeter value={stats.mastery} />
        <View className="flex-row flex-wrap gap-2">
          {due ? <Button label={`Review ${due}`} icon={Play} onPress={() => router.push({ pathname: "/review", params: { subject: subjectId } })} /> : null}
          {questionCount ? <Button label="Exam" icon={GraduationCap} variant="secondary" onPress={() => setExamOpen(true)} /> : null}
        </View>
      </Card>

      {stats.weak.length ? (
        <Card className="gap-3 p-5">
          <View className="flex-row items-center justify-between gap-3">
            <Text variant="heading">Weak topics</Text>
            <Button
              label="Practice"
              icon={Target}
              variant="secondary"
              onPress={() => router.push({ pathname: "/quiz", params: { subject: subjectId, mode: "weak_topics", count: "10" } })}
            />
          </View>
          {stats.weak.slice(0, 5).map((w) => (
            <View key={`${w.lessonId}:${w.subtopic}`} className="flex-row items-baseline justify-between gap-3 border-t border-hairline pt-2.5">
              <View className="flex-1">
                <Text variant="label">{w.subtopic}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {w.lessonTitle}
                </Text>
              </View>
              <Text variant="label" style={{ fontVariant: ["tabular-nums"] }}>
                {formatPct(w.accuracy)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      {hasAnswers ? (
        <Card className="gap-3 p-5">
          <Text variant="heading">Topic accuracy</Text>
          <Heatmap lessons={stats.lessons} />
        </Card>
      ) : null}

      {stats.trend.length ? (
        <Card className="gap-3 p-5">
          <Text variant="heading">Quiz scores</Text>
          <TrendChart points={stats.trend} />
        </Card>
      ) : null}

      <QuizSetupSheet open={examOpen} onClose={() => setExamOpen(false)} kind="subject" subjectId={subjectId} available={questionCount} />
    </View>
  );
}
