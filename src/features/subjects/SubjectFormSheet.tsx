import { useState } from "react";
import { View } from "react-native";

import { LIMITS } from "@/config/app";
import { DEFAULT_SUBJECT_COLOR, SUBJECT_COLORS } from "@/config/subjectColors";
import { createSubject, updateSubject } from "@/data/repos/subjects";
import type { Subject } from "@/data/types";
import { Button } from "@/ui/Button";
import { Sheet } from "@/ui/Sheet";
import { SwatchPicker } from "@/ui/SwatchPicker";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

type Props = { open: boolean; onClose: () => void; subject?: Subject | null; onSaved?: (s: Subject) => void };

/** Create or edit a subject folder (title + colour). The form mounts fresh on every open. */
export function SubjectFormSheet({ open, onClose, subject, onSaved }: Props) {
  return (
    <Sheet open={open} onClose={onClose} title={subject ? "Edit subject" : "New subject"}>
      {open ? <SubjectForm subject={subject} onClose={onClose} onSaved={onSaved} /> : null}
    </Sheet>
  );
}

function SubjectForm({ subject, onClose, onSaved }: Omit<Props, "open">) {
  const [title, setTitle] = useState(subject?.title ?? "");
  const [color, setColor] = useState<string>(subject?.color_hex ?? DEFAULT_SUBJECT_COLOR);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const saved = subject
        ? await updateSubject(subject.id, { title, color_hex: color })
        : await createSubject({ title, color_hex: color });
      if (saved) onSaved?.(saved);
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
        label="Subject name"
        placeholder="e.g. General Chemistry"
        value={title}
        onChangeText={(t) => {
          setTitle(t);
          setError(null);
        }}
        maxLength={LIMITS.subjectTitleMax}
        autoFocus
        returnKeyType="done"
        onSubmitEditing={save}
        error={error}
      />
      <View className="gap-2">
        <Text variant="label">Folder colour</Text>
        <SwatchPicker label="Folder colour" value={color} options={SUBJECT_COLORS} onChange={setColor} />
      </View>
      <Button label={subject ? "Save changes" : "Create subject"} loading={busy} fullWidth onPress={save} />
    </>
  );
}
