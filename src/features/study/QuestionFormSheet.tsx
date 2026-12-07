import { useState } from "react";

import type { Question } from "@/data/types";
import { Button } from "@/ui/Button";
import { Sheet } from "@/ui/Sheet";
import { TextField } from "@/ui/TextField";

import { editQuestion } from "./itemActions";

/** Fix a question by hand. Choices are one per line; the answer must match one of them. */
export function QuestionFormSheet({ open, onClose, question }: { open: boolean; onClose: () => void; question: Question | null }) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit question">
      {open && question ? <QuestionForm question={question} onClose={onClose} /> : null}
    </Sheet>
  );
}

function QuestionForm({ question, onClose }: { question: Question; onClose: () => void }) {
  const [prompt, setPrompt] = useState(question.prompt);
  const [options, setOptions] = useState(question.options_json.join("\n"));
  const [answer, setAnswer] = useState(question.correct_answer);
  const [explanation, setExplanation] = useState(question.explanation ?? "");
  const [busy, setBusy] = useState(false);
  const isMcq = question.question_type === "mcq";
  const list = options.split("\n").map((o) => o.trim()).filter(Boolean);
  const answerError =
    question.question_type === "tf" && !["True", "False"].includes(answer.trim())
      ? "Write True or False."
      : isMcq && !list.some((o) => o.toLowerCase() === answer.trim().toLowerCase())
        ? "The answer must be one of the choices."
        : null;
  const valid = prompt.trim() && answer.trim() && !answerError && (!isMcq || list.length >= 2);
  return (
    <>
      <TextField label="Question" value={prompt} onChangeText={setPrompt} multiline maxLength={2000} className="min-h-[72px] py-3" />
      {isMcq ? <TextField label="Choices" hint="One per line" value={options} onChangeText={setOptions} multiline className="min-h-[110px] py-3" /> : null}
      <TextField label="Correct answer" value={answer} onChangeText={setAnswer} error={answer.trim() ? answerError : null} />
      <TextField label="Explanation" value={explanation} onChangeText={setExplanation} multiline maxLength={2000} className="min-h-[72px] py-3" />
      <Button
        label="Save question"
        disabled={!valid}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          const match = list.find((o) => o.toLowerCase() === answer.trim().toLowerCase());
          await editQuestion(question.id, {
            prompt: prompt.trim(),
            options_json: question.question_type === "tf" ? ["True", "False"] : isMcq ? list : [],
            correct_answer: match ?? answer.trim(),
            explanation: explanation.trim() || null,
          });
          setBusy(false);
          onClose();
        }}
      />
    </>
  );
}
