import { useEffect, useState } from "react";
import { Linking, View } from "react-native";

import { BYOK } from "@/config/ai";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { ExternalLink, KeyRound, ShieldCheck, TriangleAlert } from "@/ui/icons";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

import { telemetry } from "../shell/telemetry";

import { getByokKey, looksLikeKey, maskKey, removeByokKey, saveByokKey, testByokKey, type KeyTest } from "./byokKey";

const TEST_COPY: Record<KeyTest, { title: string; body: string; tone: "neutral" | "warning" | "danger" }> = {
  ok: { title: "Key works", body: "Cortexa now uses your own free Gemini quota, straight from this phone.", tone: "neutral" },
  invalid: { title: "Google refused this key", body: "Check that you copied all of it, or create a new one in Google AI Studio.", tone: "danger" },
  quota: { title: "Key works, but it's at its free limit", body: "It resets daily. Until then Cortexa uses the shared free AI.", tone: "warning" },
  offline: { title: "You're offline", body: "Connect and test again.", tone: "warning" },
  error: { title: "Couldn't reach Google", body: "Try again in a moment.", tone: "warning" },
};

/** Settings → "Use my own free Gemini key" (plan §5.4). */
export function ByokSection() {
  const [stored, setStored] = useState<string | null | undefined>(undefined);
  const [draft, setDraft] = useState("");
  const [result, setResult] = useState<KeyTest | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const { colors } = useTheme();

  useEffect(() => {
    void getByokKey().then(setStored);
  }, []);

  const test = async (key: string) => {
    setBusy(true);
    const r = await testByokKey(key);
    setResult(r);
    setBusy(false);
    return r;
  };

  const save = async () => {
    const key = draft.trim();
    const r = await test(key);
    if (r === "invalid") return; // never store a key Google refused
    await saveByokKey(key);
    void telemetry.track("byok_key_saved", { test: r });
    setStored(key);
    setDraft("");
  };

  const feedback = result ? TEST_COPY[result] : null;

  return (
    <View className="gap-4">
      {stored ? (
        <View className="flex-row items-center gap-3">
          <ShieldCheck size={icons.md} color={colors.success} strokeWidth={icons.stroke} />
          <View className="flex-1">
            <Text variant="label">Your key is on</Text>
            <Text variant="caption" tone="muted">
              {maskKey(stored)} · stored only on this phone
            </Text>
          </View>
        </View>
      ) : (
        <>
          <Text variant="body" tone="muted" className="max-w-measure">
            Generate as much as your own free Google quota allows, with no Cortexa daily limits. Your key stays on this phone and is
            sent only to Google.
          </Text>
          <View className="gap-1.5">
            <Text variant="caption" tone="muted">1. Open Google AI Studio and sign in with a Google account.</Text>
            <Text variant="caption" tone="muted">2. Choose &ldquo;Create API key&rdquo; (free, no card needed).</Text>
            <Text variant="caption" tone="muted">3. Copy the key and paste it here.</Text>
          </View>
          <Button label="Open Google AI Studio" icon={ExternalLink} variant="ghost" className="-ml-4 self-start" onPress={() => void Linking.openURL(BYOK.guideUrl)} />
          <TextField
            label="Gemini API key"
            value={draft}
            onChangeText={(v) => {
              setDraft(v);
              setResult(null);
            }}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            placeholder="AIza…"
            error={draft && !looksLikeKey(draft) ? "That doesn't look like a key: it should be one word of letters and numbers." : null}
          />
        </>
      )}

      {feedback ? <Banner icon={result === "ok" ? ShieldCheck : TriangleAlert} tone={feedback.tone} title={feedback.title} body={feedback.body} /> : null}

      {stored ? (
        <View className="flex-row flex-wrap gap-2">
          <Button label="Test key" icon={KeyRound} variant="secondary" loading={busy} onPress={() => void test(stored)} />
          <Button label="Remove key" variant="ghost" onPress={() => setConfirmRemove(true)} />
        </View>
      ) : (
        <Button label="Save and test" icon={KeyRound} loading={busy} disabled={!looksLikeKey(draft)} onPress={() => void save()} />
      )}

      <Text variant="caption" tone="faint" className="max-w-measure">
        Never share your key: anyone who has it can use your quota. Google&rsquo;s own terms apply to what you send with it.
      </Text>

      <ConfirmSheet
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title="Remove your key?"
        description="Cortexa goes back to the shared free AI and its daily limits. The key is deleted from this phone."
        confirmLabel="Remove key"
        onConfirm={async () => {
          await removeByokKey();
          setStored(null);
          setResult(null);
        }}
      />
    </View>
  );
}
