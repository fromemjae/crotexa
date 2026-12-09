import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, View } from "react-native";

import { QUIZ } from "@/config/study";
import { finishAttempt, recordAnswer, startAttempt, type AnswerInput } from "@/data/repos/study";
import type { QuizMode } from "@/data/types";
import { buildQuiz, type BuiltQuiz } from "@/features/quiz/buildQuiz";
import { telemetry } from "@/features/shell/telemetry";
import { isCorrect } from "@/study/grading";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { EmptyState } from "@/ui/EmptyState";
import { Check, CircleX, Clock } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { onControl, radioKeys } from "@/ui/radioKeys";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

const fmtClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Quiz runner (plan §8.E). Instant mode checks each answer with its explanation; exam mode
 * hides results until the end and runs a countdown (auto-submits at zero). Every answer is
 * logged for analytics; results open the post-quiz review.
 */
export default function QuizScreen() {
  const p = useLocalSearchParams<{ lesson?: string; subject?: string; mode?: QuizMode; count?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const mode: QuizMode = p.mode ?? "lesson_instant";
  const instant = mode === "lesson_instant" || mode === "weak_topics";
  const [quiz, setQuiz] = useState<BuiltQuiz | null | undefined>(undefined);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const shownAt = useRef(0);
  const times = useRef<Record<string, number>>({});

  useEffect(() => {
    void (async () => {
      const built = await buildQuiz({ mode, lessonId: p.lesson, subjectId: p.subject, count: Number(p.count) || QUIZ.lessonDefault });
      setQuiz(built);
      if (built && built.items.length) {
        const a = await startAttempt({ subjectId: built.subjectId, lessonId: built.lessonId, mode, total: built.items.length });
        setAttemptId(a.id);
        if (!instant) setSecondsLeft(built.items.length * QUIZ.secondsPerQuestion);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const items = quiz?.items ?? [];
  const q = items[index];
  const answer = q ? (answers[q.id] ?? "") : "";
  const isChecked = q ? q.id in checked : false;

  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);

  const elapsed = () => Date.now() - shownAt.current;

  const submit = async () => {
    if (!attemptId || submitting) return;
    setSubmitting(true);
    const pending: AnswerInput[] = instant
      ? []
      : items.map((it) => ({ questionId: it.id, answer: answers[it.id] ?? null, correct: isCorrect(it, answers[it.id]), timeMs: times.current[it.id] ?? null }));
    const done = await finishAttempt(attemptId, pending);
    if (done) void telemetry.track("quiz_finished", { mode, questions: done.total_questions, score_pct: Math.round((100 * done.score) / Math.max(1, done.total_questions)), timed_out: secondsLeft === 0 });
    router.replace({ pathname: "/attempt/[id]", params: { id: attemptId } });
  };

  // Exam countdown; auto-submit at zero.
  useEffect(() => {
    if (secondsLeft === null) return;
    const t = setTimeout(() => (secondsLeft <= 0 ? void submit() : setSecondsLeft(secondsLeft - 1)), secondsLeft <= 0 ? 0 : 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]); // eslint-disable-line react-hooks/exhaustive-deps

  const check = async () => {
    if (!q || !attemptId || !answer.trim()) return;
    const correct = isCorrect(q, answer);
    setChecked((c) => ({ ...c, [q.id]: correct }));
    await recordAnswer(attemptId, { questionId: q.id, answer, correct, timeMs: elapsed() });
  };

  const choose = (v: string) => {
    if (!q || isChecked) return;
    times.current[q.id] = (times.current[q.id] ?? 0) + elapsed();
    shownAt.current = Date.now();
    setAnswers((a) => ({ ...a, [q.id]: v }));
  };

  const next = () => (index < items.length - 1 ? setIndex(index + 1) : void submit());

  useEffect(() => {
    if (Platform.OS !== "web" || !q) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
        if (e.key === "Enter" && instant && !isChecked) void check();
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= q.shownOptions.length) choose(q.shownOptions[n - 1]!);
      else if (e.key === "Enter" && !onControl(t)) {
        if (instant && !isChecked) void check();
        else next();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (quiz === undefined) return <Screen header={<ScreenHeader eyebrow="Quiz" />}>{null}</Screen>;
  if (!quiz || !items.length || !q) {
    return (
      <Screen header={<ScreenHeader eyebrow="Quiz" />}>
        <View className="pt-6">
          <EmptyState
            title={mode === "weak_topics" ? "No weak topics right now" : "No questions to ask"}
            body={mode === "weak_topics" ? "A topic counts as weak below 75% after at least 5 answers. Keep quizzing and it'll show up here." : "This lesson has no unflagged questions yet."}
          />
        </View>
      </Screen>
    );
  }

  const correct = checked[q.id];
  const keys = radioKeys(q.shownOptions.indexOf(answer));
  const answeredCount = Object.keys(instant ? checked : answers).length;

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow={quiz.title}
          backLabel="Leave quiz"
          actions={
            secondsLeft !== null ? (
              <View className="flex-row items-center gap-1.5 pr-3" accessibilityLabel={`${fmtClock(secondsLeft)} left`} role="timer">
                <Clock size={icons.sm} color={secondsLeft < 60 ? colors.danger : colors.muted} strokeWidth={icons.stroke} />
                <Text variant="meta" className="tabular-nums" tone={secondsLeft < 60 ? "danger" : "muted"}>
                  {fmtClock(secondsLeft)}
                </Text>
              </View>
            ) : null
          }
        />
      }
    >
      <View className="gap-5 pt-3">
        <View className="gap-2">
          <ProgressBar value={answeredCount / items.length} label="Quiz progress" />
          <Text variant="meta" className="tabular-nums" tone="muted">
            Question {index + 1} of {items.length}
            {q.subtopic ? ` · ${q.subtopic}` : ""}
          </Text>
        </View>

        <Text variant="title" aria-live="polite">
          {q.prompt}
        </Text>

        {q.question_type === "identification" ? (
          <TextField
            label="Your answer"
            value={answer}
            onChangeText={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
            editable={!isChecked}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
          />
        ) : (
          <View role="radiogroup" accessibilityLabel="Choices" className="gap-2" {...keys.group}>
            {q.shownOptions.map((o, i) => {
              const selected = answer === o;
              const isRight = isChecked && o.toLowerCase() === q.correct_answer.toLowerCase();
              const isWrongPick = isChecked && selected && !correct;
              return (
                <Pressable
                  key={o}
                  {...keys.option(i)}
                  role="radio"
                  aria-checked={selected}
                  accessibilityLabel={`${o}${isRight ? ", correct answer" : isWrongPick ? ", your answer, incorrect" : ""}`}
                  disabled={isChecked}
                  onPress={() => choose(o)}
                  className={cn(
                    "min-h-field flex-row items-center gap-3 rounded-md border px-4 py-3 transition-colors duration-fast",
                    isRight ? "border-success bg-surface" : isWrongPick ? "border-danger bg-surface" : selected ? "border-accent bg-accent-wash" : "border-outline bg-surface hover:bg-hover",
                  )}
                >
                  <Text variant="meta" tone="muted" className="hidden w-4 lg:flex">
                    {i + 1}
                  </Text>
                  <View className={cn("h-5 w-5 items-center justify-center rounded-full border-2", selected ? "border-accent" : "border-outline")}>
                    {selected ? <View className="h-2.5 w-2.5 rounded-full bg-accent" /> : null}
                  </View>
                  <Text variant="body" className="flex-1">
                    {o}
                  </Text>
                  {isRight ? <Check size={icons.md} color={colors.success} strokeWidth={icons.strokeBold} /> : isWrongPick ? <CircleX size={icons.md} color={colors.danger} strokeWidth={icons.stroke} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}

        {instant && isChecked ? (
          <View className={cn("gap-2 rounded-lg border p-4", correct ? "border-success" : "border-danger")} role="status" aria-live="polite">
            <Text variant="label" tone={correct ? "success" : "danger"}>
              {correct ? "Correct" : `Not quite. Answer: ${q.correct_answer}`}
            </Text>
            {q.explanation ? (
              <Text variant="body" tone="muted">
                {q.explanation}
              </Text>
            ) : null}
            {q.source_chunk_id ? (
              <Button
                label="View in source"
                variant="ghost"
                className="-ml-4 self-start"
                onPress={() => router.push({ pathname: "/lesson/[id]/source", params: { id: q.lesson_id, chunk: q.source_chunk_id!, question: q.id } })}
              />
            ) : null}
          </View>
        ) : null}

        <View className="gap-3 pb-4">
          {instant && !isChecked ? (
            <Button label="Check answer" onPress={() => void check()} disabled={!answer.trim()} />
          ) : (
            <Button
              label={index === items.length - 1 ? (instant ? "See results" : "Submit exam") : "Next question"}
              loading={submitting}
              onPress={next}
            />
          )}
          {!instant ? (
            <View className="flex-row justify-between">
              <Button label="Previous" variant="ghost" disabled={index === 0} onPress={() => setIndex(index - 1)} />
              {index < items.length - 1 ? <Button label="Submit now" variant="ghost" onPress={() => void submit()} /> : null}
            </View>
          ) : null}
          <Text variant="caption" tone="muted" className="hidden lg:flex">
            {q.question_type === "identification" ? "Enter checks" : `Keys 1–${q.shownOptions.length} choose · Enter ${instant ? "checks" : "goes next"}`}
          </Text>
        </View>
      </View>
    </Screen>
  );
}
