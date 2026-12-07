import { useRouter } from "expo-router";
import { useState } from "react";

import { QUIZ } from "@/config/study";
import { Button } from "@/ui/Button";
import { Play } from "@/ui/icons";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Sheet } from "@/ui/Sheet";
import { Stepper } from "@/ui/Stepper";
import { Text } from "@/ui/Text";

type Props = { open: boolean; onClose: () => void; available: number } & ({ kind: "lesson"; lessonId: string } | { kind: "subject"; subjectId: string });

/** Quiz options: instant feedback or timed exam (lesson), or the cumulative exam (subject). */
export function QuizSetupSheet(props: Props) {
  return (
    <Sheet
      open={props.open}
      onClose={props.onClose}
      title={props.kind === "lesson" ? "Quiz this lesson" : "Cumulative exam"}
      description={
        props.kind === "subject"
          ? `Half from your weak topics, a third you haven't seen, the rest at random. Flagged questions are left out. ${QUIZ.secondsPerQuestion} s per question.`
          : undefined
      }
    >
      {props.open ? <SetupForm {...props} /> : null}
    </Sheet>
  );
}

function SetupForm(props: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<"instant" | "exam">("instant");
  const max = Math.max(1, Math.min(QUIZ.max, props.available));
  const [count, setCount] = useState(Math.min(props.kind === "lesson" ? QUIZ.lessonDefault : QUIZ.examDefault, max));
  const start = () => {
    props.onClose();
    const params =
      props.kind === "lesson"
        ? { lesson: props.lessonId, mode: mode === "instant" ? "lesson_instant" : "lesson_exam", count: String(count) }
        : { subject: props.subjectId, mode: "subject_exam", count: String(count) };
    router.push({ pathname: "/quiz", params });
  };
  return (
    <>
      {props.kind === "lesson" ? (
        <>
          <SegmentedControl
            label="Mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: "instant", label: "Check as I go" },
              { value: "exam", label: "Timed exam" },
            ]}
          />
          <Text variant="caption" tone="muted">
            {mode === "instant"
              ? "See if you're right after each question, with the explanation and the passage it came from."
              : `${QUIZ.secondsPerQuestion} seconds per question, results at the end, like the real thing.`}
          </Text>
        </>
      ) : null}
      <Stepper label="Questions" value={count} min={Math.min(QUIZ.min, max)} max={max} step={1} onChange={setCount} />
      <Button label="Start" icon={Play} onPress={start} disabled={props.available === 0} />
    </>
  );
}
