import { useState } from "react";

import { LIMITS } from "@/config/app";
import { createLesson, renameLesson } from "@/data/repos/lessons";
import type { Lesson } from "@/data/types";
import { Button } from "@/ui/Button";
import { Sheet } from "@/ui/Sheet";
import { TextField } from "@/ui/TextField";

type Props = { open: boolean; onClose: () => void; subjectId: string; lesson?: Lesson | null };

/** Add a lesson to a subject, or rename one. Uploading sources arrives in Phase 2. */
export function LessonFormSheet({ open, onClose, subjectId, lesson }: Props) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={lesson ? "Rename lesson" : "New lesson"}
      description={lesson ? undefined : "Name it after the lecture or chapter. You'll add files to it next."}
    >
      {open ? <LessonForm subjectId={subjectId} lesson={lesson} onClose={onClose} /> : null}
    </Sheet>
  );
}

function LessonForm({ subjectId, lesson, onClose }: Omit<Props, "open">) {
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      if (lesson) await renameLesson(lesson.id, title);
      else await createLesson(subjectId, title);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <TextField
        label="Lesson name"
        placeholder="e.g. Week 3: Chemical bonding"
        value={title}
        onChangeText={(t) => {
          setTitle(t);
          setError(null);
        }}
        maxLength={LIMITS.lessonTitleMax}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        error={error}
      />
      <Button label={lesson ? "Save name" : "Add lesson"} loading={busy} fullWidth onPress={save} />
    </>
  );
}
