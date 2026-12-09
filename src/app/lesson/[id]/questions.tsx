import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";

import type { Question } from "@/data/types";
import { useAiAvailability } from "@/features/generation/useAiAvailability";
import { useLessonData } from "@/features/lessons/useLessonData";
import { FlagSheet } from "@/features/study/FlagSheet";
import { unflagItem } from "@/features/study/itemActions";
import { QuestionFormSheet } from "@/features/study/QuestionFormSheet";
import { useRegenerate } from "@/features/study/useRegenerate";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Check, Flag, Pencil, RotateCcw, TriangleAlert } from "@/ui/icons";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { StatusBadge } from "@/ui/StatusBadge";
import { Text } from "@/ui/Text";

const TYPE_LABEL = { mcq: "Multiple choice", tf: "True or false", identification: "Identification" } as const;

function QuestionRow({
  q,
  n,
  open,
  onToggle,
  onEdit,
  onFlag,
  regen,
  canRegenerate,
}: {
  q: Question;
  n: number;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onFlag: () => void;
  regen: ReturnType<typeof useRegenerate>;
  canRegenerate: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View className="border-b border-hairline py-4">
      <Pressable role="button" aria-expanded={open} onPress={onToggle} className="gap-2">
        <View className="flex-row items-center gap-2">
          <Text variant="meta" tone="faint">
            {String(n).padStart(2, "0")} · {TYPE_LABEL[q.question_type]}
            {q.subtopic ? ` · ${q.subtopic}` : ""}
          </Text>
          {q.flagged ? <StatusBadge label="Flagged" tone="danger" /> : null}
        </View>
        <Text variant="reading">{q.prompt}</Text>
        {!open ? (
          <Text variant="caption" tone="accent">
            Show answer
          </Text>
        ) : null}
      </Pressable>
      {open ? (
        <View className="mt-3 gap-3">
          {q.options_json.length ? (
            <View className="gap-1.5">
              {q.options_json.map((o) => {
                const right = o === q.correct_answer;
                return (
                  <View key={o} className={`min-h-field flex-row items-center gap-2 rounded-md border px-3 py-2 ${right ? "border-success/50 bg-success/10" : "border-hairline"}`}>
                    {right ? <Check size={icons.sm} color={colors.success} strokeWidth={icons.strokeBold} /> : <View className="w-4" />}
                    <Text variant="body" className="flex-1">
                      {o}
                    </Text>
                    {right ? (
                      <Text variant="meta" tone="success">
                        Answer
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : (
            <Text variant="body">
              <Text variant="label" tone="success">
                Answer:{" "}
              </Text>
              {q.correct_answer}
            </Text>
          )}
          {q.explanation ? (
            <Text variant="body" tone="muted" className="max-w-measure">
              {q.explanation}
            </Text>
          ) : null}
          {q.source_quote ? (
            <View className="border-l-2 border-accent/60 pl-3">
              <Text variant="caption" tone="muted">
                From your file
              </Text>
              <Text variant="body" className="font-sans-italic">
                &ldquo;{q.source_quote}&rdquo;
              </Text>
            </View>
          ) : null}
          <View className="-ml-3 flex-row flex-wrap">
            <Button label="Edit" icon={Pencil} variant="ghost" onPress={onEdit} />
            {q.flagged ? (
              <Button label="Unflag" icon={Flag} variant="ghost" onPress={() => void unflagItem("question", q.id)} />
            ) : (
              <Button label="Flag" icon={Flag} variant="ghost" onPress={onFlag} />
            )}
            {canRegenerate && q.source_chunk_id ? (
              <Button label="Regenerate" icon={RotateCcw} variant="ghost" loading={regen.busyId === q.id} onPress={() => void regen.run("question", q.id)} />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Question bank for a lesson: review answers and sources, fix, flag or regenerate items. */
export default function QuestionsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLessonData(id);
  const ai = useAiAvailability();
  const regen = useRegenerate();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Question | null>(null);
  const [flagging, setFlagging] = useState<string | null>(null);

  if (!data) return <Screen header={<ScreenHeader />}>{null}</Screen>;
  const { lesson, questions } = data;
  const toggle = (qid: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      return next;
    });

  return (
    <Screen header={<ScreenHeader eyebrow="Questions" title={`Questions: ${lesson.title}`} backLabel={`Back to ${lesson.title}`} />}>
      <View className="gap-1 pb-5 pt-4">
        <Text variant="title">{lesson.title}</Text>
        <Text variant="caption" tone="muted" className="max-w-measure">
          Every question quotes your file. Flag anything wrong: flagged questions stay out of quizzes until fixed.
        </Text>
      </View>
      {regen.error ? <Banner icon={TriangleAlert} tone="warning" title="Couldn't regenerate" body={regen.error} className="mb-4" /> : null}
      {questions.length === 0 ? (
        <EmptyState title="No questions yet" body="Questions appear here once your reviewer is made." />
      ) : (
        <View className="border-t border-hairline">
          {questions.map((q, i) => (
            <QuestionRow
              key={q.id}
              q={q}
              n={i + 1}
              open={open.has(q.id)}
              onToggle={() => toggle(q.id)}
              onEdit={() => setEditing(q)}
              onFlag={() => setFlagging(q.id)}
              regen={regen}
              canRegenerate={ai === "ready"}
            />
          ))}
        </View>
      )}
      <QuestionFormSheet open={editing !== null} onClose={() => setEditing(null)} question={editing} />
      <FlagSheet open={flagging !== null} onClose={() => setFlagging(null)} itemType="question" itemId={flagging} />
    </Screen>
  );
}
