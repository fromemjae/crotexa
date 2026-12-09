import { useState } from "react";
import { View } from "react-native";

import { LIMITS } from "@/config/app";
import { updateProfile } from "@/data/repos/profile";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

/** The name shown in the side panel. `name` is the saved one; typing doesn't change it until Save. */
export function NameField({ userId, name }: { userId: string; name: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = draft !== null && draft.trim() !== name;

  const save = async () => {
    if (!changed) return;
    if (!draft.trim()) return setError("Enter a name.");
    await updateProfile(userId, { display_name: draft.trim() });
    setDraft(null);
    setSaved(true);
  };

  return (
    <View className="gap-3">
      <TextField
        label="Your name"
        hint="Shown in the side panel. Only you see it."
        value={draft ?? name}
        onChangeText={(t) => {
          setDraft(t);
          setSaved(false);
          setError(null);
        }}
        maxLength={LIMITS.displayNameMax}
        autoComplete="name"
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        error={error}
      />
      {changed ? <Button label="Save name" variant="secondary" onPress={() => void save()} /> : null}
      <View role="status" aria-live="polite">
        {saved ? (
          <Text variant="caption" tone="success">
            Name saved.
          </Text>
        ) : null}
      </View>
    </View>
  );
}
