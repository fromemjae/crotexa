import * as DocumentPicker from "expo-document-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { DEFAULT_GENERATION, GENERATION_LIMITS, type GenerationSettings } from "@/config/ai";
import { ACCEPTED_TYPES } from "@/config/ingest";
import { getMeta, setMeta } from "@/data/local/db";
import type { Lesson } from "@/data/types";
import { SETTINGS_KEY } from "@/features/generation/jobs";
import { enqueueGeneration } from "@/features/generation/generate";
import { useAiAvailability } from "@/features/generation/useAiAvailability";
import { findDuplicateLesson, prepareFile, saveAsLessons, titleFromFileName, type PreparedFile } from "@/features/ingest/ingestService";
import { useSubject } from "@/features/subjects/useSubjects";
import { useTheme } from "@/theme/ThemeProvider";
import { IngestError, INGEST_MESSAGES } from "@/ingest/types";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { PressableCard } from "@/ui/Card";
import { FileUp, TriangleAlert } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Stepper } from "@/ui/Stepper";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";
import { Toggle } from "@/ui/Toggle";

type Phase =
  | { name: "pick" }
  | { name: "reading"; label: string; fraction: number; fileName: string }
  | { name: "review"; file: PreparedFile; duplicate: Lesson | null }
  | { name: "error"; title: string; body: string };

const MIME_TYPES = Object.values(ACCEPTED_TYPES).flat() as string[];
const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Add a file to a subject (plan §6): pick → read on the phone → review & settings → save.
 * The file never leaves the phone; only the cleaned text goes to the AI relay.
 */
export default function UploadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const subject = useSubject(id);
  const ai = useAiAvailability();
  const { colors } = useTheme();
  const [phase, setPhase] = useState<Phase>({ name: "pick" });
  const [title, setTitle] = useState("");
  const [settings, setSettings] = useState<GenerationSettings>(DEFAULT_GENERATION);
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [saving, setSaving] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    void getMeta<Partial<GenerationSettings>>(SETTINGS_KEY, {}).then((s) => setSettings({ ...DEFAULT_GENERATION, ...s }));
    return () => {
      cancelled.current = true;
    };
  }, []);

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: MIME_TYPES, multiple: false, copyToCacheDirectory: false });
    const asset = res.canceled ? null : res.assets[0];
    if (!asset) return;
    const blob: Blob | undefined = asset.file ?? (await fetch(asset.uri).then((r) => r.blob()));
    setPhase({ name: "reading", label: "Opening file", fraction: 0, fileName: asset.name });
    try {
      const file = await prepareFile(
        { name: asset.name, type: asset.mimeType ?? blob?.type ?? "", size: asset.size ?? blob?.size ?? 0, arrayBuffer: () => blob!.arrayBuffer(), blob },
        (p) => !cancelled.current && setPhase({ name: "reading", label: p.label, fraction: p.fraction, fileName: asset.name }),
      );
      if (cancelled.current) return;
      setTitle(titleFromFileName(asset.name));
      setPhase({ name: "review", file, duplicate: id ? await findDuplicateLesson(id, file.hash) : null });
    } catch (e) {
      const msg = e instanceof IngestError ? INGEST_MESSAGES[e.code] : { title: "Something went wrong reading this file", body: e instanceof Error ? e.message : String(e) };
      setPhase({ name: "error", ...msg });
    }
  };

  const save = async (file: PreparedFile) => {
    if (!id) return;
    setSaving(true);
    const useAi = ai === "ready" || ai === "offline";
    await setMeta(SETTINGS_KEY, settings);
    const ids = await saveAsLessons(id, file, title.trim() || titleFromFileName(file.name), { status: useAi ? "queued" : "basic", keepOriginal });
    if (useAi) for (const lessonId of ids) await enqueueGeneration(lessonId, settings);
    router.replace({ pathname: "/lesson/[id]", params: { id: ids[0]! } });
  };

  const set = <K extends keyof GenerationSettings>(k: K, v: GenerationSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <Screen header={<ScreenHeader eyebrow={subject?.title ?? "Add from file"} backLabel="Cancel" />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="display">Add from file</Text>
        <Text variant="body" tone="muted" className="max-w-measure">
          Your file is read on this phone. Only the cleaned text is used to make your reviewer, cards and questions.
        </Text>
      </View>

      {phase.name === "pick" ? (
        <PressableCard onPress={pick} accessibilityLabel="Choose a file" className="items-start gap-3 border-dashed p-6">
          <FileUp size={28} color={colors.accent} strokeWidth={1.5} />
          <Text variant="heading" className="font-serif-medium text-[22px]">
            Choose a file
          </Text>
          <Text variant="body" tone="muted">
            PDF, Word (.docx), PowerPoint (.pptx), text, or a photo of your notes. Up to 30 MB.
          </Text>
        </PressableCard>
      ) : null}

      {phase.name === "reading" ? (
        <View className="gap-4 rounded-lg border border-hairline bg-surface p-5" aria-live="polite">
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {phase.fileName}
          </Text>
          <Text variant="heading">{phase.label}</Text>
          <ProgressBar value={phase.fraction} label={phase.label} />
          <Text variant="caption" tone="muted">
            Keep the app open. Scanned pages take a few seconds each.
          </Text>
        </View>
      ) : null}

      {phase.name === "error" ? (
        <View className="gap-4">
          <Banner icon={TriangleAlert} tone="danger" title={phase.title} body={phase.body} />
          <Button label="Choose another file" variant="secondary" onPress={() => setPhase({ name: "pick" })} />
        </View>
      ) : null}

      {phase.name === "review" ? (
        <View className="gap-6">
          <View className="gap-2">
            <Text variant="meta" tone="muted">
              {[
                phase.file.kind.toUpperCase(),
                phase.file.kind === "pdf" || phase.file.kind === "pptx" ? `${phase.file.pageCount} ${phase.file.kind === "pptx" ? "slides" : "pages"}` : null,
                `${fmt(phase.file.totalWords)} words`,
                phase.file.usedOcr ? "read from a scan" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <TextField label="Lesson title" value={title} onChangeText={setTitle} maxLength={120} />
          </View>

          {phase.duplicate ? (
            <Banner
              icon={TriangleAlert}
              tone="warning"
              title="You've already added this file"
              body={`It's in "${phase.duplicate.title}". Open that lesson to reuse its reviewer, or add it again as a new lesson.`}
              action={{ label: "Open existing lesson", onPress: () => router.replace({ pathname: "/lesson/[id]", params: { id: phase.duplicate!.id } }) }}
            />
          ) : null}
          {phase.file.parts.length > 1 ? (
            <Banner
              icon={FileUp}
              title={`This file becomes ${phase.file.parts.length} lessons`}
              body="Each lesson holds up to 50 pages or 15,000 words, so reviewers stay focused and free AI limits go further."
            />
          ) : null}

          {ai === "ready" || ai === "offline" ? (
            <View className="gap-5 border-t border-hairline pt-5">
              <Text variant="heading">What to make</Text>
              <SegmentedControl
                label="Language"
                value={settings.language}
                onChange={(v) => set("language", v)}
                options={[
                  { value: "match", label: "Same as file" },
                  { value: "en", label: "English" },
                  { value: "fil", label: "Filipino" },
                ]}
              />
              <SegmentedControl
                label="Difficulty"
                value={settings.difficulty}
                onChange={(v) => set("difficulty", v)}
                options={[
                  { value: "easy", label: "Easy" },
                  { value: "medium", label: "Medium" },
                  { value: "hard", label: "Hard" },
                ]}
              />
              <Stepper label="Flashcards" value={settings.flashcards} min={5} max={GENERATION_LIMITS.flashcardsMax} step={5} onChange={(v) => set("flashcards", v)} />
              <Stepper label="Questions" value={settings.questions} min={5} max={GENERATION_LIMITS.questionsMax} step={5} onChange={(v) => set("questions", v)} />
              <Toggle
                label="Keep the original file"
                hint="Off: only the text is kept and the file is discarded. On: a private copy is stored in your account."
                value={keepOriginal}
                onChange={setKeepOriginal}
              />
              <Text variant="caption" tone="muted" className="max-w-measure">
                Your file&rsquo;s text is sent to a free AI service, which may use it to improve its products. Don&rsquo;t upload
                personal or sensitive documents.
              </Text>
            </View>
          ) : (
            <Banner
              icon={TriangleAlert}
              title="Basic mode"
              body={
                ai === "not_configured"
                  ? "AI isn't set up on this copy of Cortexa. The lesson keeps your text; you can add cards by hand."
                  : "Sign in to make a reviewer, cards and questions with AI. Without it, the lesson keeps your text and you can add cards by hand."
              }
            />
          )}

          <View className="gap-3 pb-4">
            <Button
              label={ai === "ready" || ai === "offline" ? (phase.file.parts.length > 1 ? "Make reviewers" : "Make reviewer") : "Save lesson"}
              loading={saving}
              onPress={() => void save(phase.file)}
            />
            <Button label="Choose another file" variant="secondary" disabled={saving} onPress={() => setPhase({ name: "pick" })} />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
