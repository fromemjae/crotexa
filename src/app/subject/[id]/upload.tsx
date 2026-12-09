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
import { useAuth } from "@/features/auth/AuthProvider";
import { useAiAvailability } from "@/features/generation/useAiAvailability";
import { canFetchPages, parseLink, prepareArticle, preparePasted } from "@/features/ingest/linkService";
import { findDuplicateLesson, prepareFile, saveAsLessons, titleFromFileName, type PreparedFile } from "@/features/ingest/ingestService";
import { useSubject } from "@/features/subjects/useSubjects";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { SOURCE_LABEL } from "@/features/lessons/sourceLabel";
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

type From = "file" | "link" | "text";

const MIME_TYPES = Object.values(ACCEPTED_TYPES).flat() as string[];
const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Add a lesson to a subject (plan §6, §8.A) from a file, a link or pasted text: read on the phone →
 * review & settings → save. Files never leave the phone; only the cleaned text goes to the AI relay.
 */
export default function UploadScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const subject = useSubject(id);
  const ai = useAiAvailability();
  const signedIn = useAuth().state === "signed-in";
  const { colors } = useTheme();
  const [phase, setPhase] = useState<Phase>({ name: "pick" });
  const [from, setFrom] = useState<From>("file");
  const [linkText, setLinkText] = useState("");
  const [pasted, setPasted] = useState("");
  const link = parseLink(linkText);
  const fetchable = link?.kind === "web" && canFetchPages(signedIn);
  const [title, setTitle] = useState("");
  const [settings, setSettings] = useState<GenerationSettings>(DEFAULT_GENERATION);
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [useAiChoice, setUseAiChoice] = useState(true);
  const [visionOcr, setVisionOcr] = useState(true);
  const aiOn = ai === "ready" || ai === "offline";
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
        { visionOcr: ai === "ready" && visionOcr },
      );
      await review(file, titleFromFileName(asset.name));
    } catch (e) {
      showError(e);
    }
  };

  const showError = (e: unknown) =>
    setPhase({ name: "error", ...(e instanceof IngestError ? INGEST_MESSAGES[e.code] : { title: "Something went wrong", body: e instanceof Error ? e.message : String(e) }) });

  const review = async (file: PreparedFile, suggested: string) => {
    if (cancelled.current) return;
    setTitle(suggested);
    setPhase({ name: "review", file, duplicate: id ? await findDuplicateLesson(id, file.hash) : null });
  };

  const openLink = async () => {
    if (!link) return;
    setPhase({ name: "reading", label: "Opening the page", fraction: 0.3, fileName: link.url });
    try {
      const { file, title: pageTitle } = await prepareArticle(link.url);
      await review(file, pageTitle);
    } catch (e) {
      showError(e);
    }
  };

  const readPasted = async () => {
    try {
      await review(await preparePasted(pasted, from === "link" ? link : null), "");
    } catch (e) {
      showError(e);
    }
  };

  const save = async (file: PreparedFile) => {
    if (!id) return;
    setSaving(true);
    const useAi = aiOn && useAiChoice;
    await setMeta(SETTINGS_KEY, settings);
    const ids = await saveAsLessons(id, file, title.trim() || (file.blob ? titleFromFileName(file.name) : file.name), { status: useAi ? "queued" : "basic", keepOriginal: signedIn && keepOriginal });
    if (useAi) for (const lessonId of ids) await enqueueGeneration(lessonId, settings);
    router.replace({ pathname: "/lesson/[id]", params: { id: ids[0]! } });
  };

  const set = <K extends keyof GenerationSettings>(k: K, v: GenerationSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));

  return (
    <Screen header={<ScreenHeader eyebrow={subject?.title ?? "Add lesson"} title="Add lesson" backLabel="Cancel" />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="display">Add lesson</Text>
        <Text variant="body" tone="muted" className="max-w-measure">
          Files are read on this phone. Only the cleaned text is used to make your reviewer, cards and questions.
        </Text>
      </View>

      {phase.name === "pick" ? (
        <View className="mb-5">
          <SegmentedControl<From>
            label="Add from"
            value={from}
            onChange={setFrom}
            options={[
              { value: "file", label: "File" },
              { value: "link", label: "Link" },
              { value: "text", label: "Text" },
            ]}
          />
        </View>
      ) : null}

      {phase.name === "pick" && from !== "file" ? (
        <View className="gap-5">
          {from === "link" ? (
            <TextField
              label="Link to an article or YouTube video"
              value={linkText}
              onChangeText={setLinkText}
              placeholder="https://"
              autoCapitalize="none"
              autoCorrect={false}
              inputMode="url"
              returnKeyType="go"
              onSubmitEditing={() => (fetchable ? void openLink() : undefined)}
              error={linkText.trim() && !link ? "That doesn't look like a link." : null}
            />
          ) : null}
          {from === "link" && fetchable ? <Button label="Get article" onPress={() => void openLink()} /> : null}
          {from === "text" || (link && !fetchable) ? (
            <>
              {link?.kind === "youtube" && from === "link" ? (
                <View className="gap-1.5">
                  <Text variant="label">Copy the video&rsquo;s transcript</Text>
                  <Text variant="caption" tone="muted">1. Open the video on youtube.com in a browser. A computer is easiest.</Text>
                  <Text variant="caption" tone="muted">2. Open the description and choose &ldquo;Show transcript&rdquo;.</Text>
                  <Text variant="caption" tone="muted">3. Select all of it, copy, and paste it here. Cortexa removes the times.</Text>
                </View>
              ) : from === "link" ? (
                <Text variant="caption" tone="muted">
                  Cortexa can open links for you once you&rsquo;re signed in. For now, copy the article&rsquo;s text in your browser and paste it here.
                </Text>
              ) : null}
              <TextField
                label={from === "link" && link?.kind === "youtube" ? "Transcript" : "Text"}
                value={pasted}
                onChangeText={setPasted}
                multiline
                className="h-[36vh] py-3"
                textAlignVertical="top"
                placeholder="Paste here"
              />
              <Button label="Continue" disabled={!pasted.trim()} onPress={() => void readPasted()} />
            </>
          ) : null}
          <Text variant="caption" tone="muted" className="max-w-measure">
            Use only material you&rsquo;re allowed to study from. Your copy stays private.
          </Text>
        </View>
      ) : null}

      {phase.name === "pick" && from === "file" ? (
        <PressableCard role="button" onPress={pick} className="items-start gap-3 border-dashed p-6">
          <FileUp size={icons.lg} color={colors.accent} strokeWidth={icons.stroke} />
          <Text variant="subtitle">
            Choose a file
          </Text>
          <Text variant="body" tone="muted">
            PDF, Word (.docx), PowerPoint (.pptx), text, or a photo of your notes. Up to 30 MB.
          </Text>
        </PressableCard>
      ) : null}
      {phase.name === "pick" && from === "file" && ai === "ready" ? (
        <View className="mt-5">
          <Toggle
            label="Read photos and scans with AI"
            hint="Sharper for handwriting. Off: read only on this phone (slower, less accurate). Pages are sent to Google's free Gemini."
            value={visionOcr}
            onChange={setVisionOcr}
          />
        </View>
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
          {from === "file" ? (
            <Button label="Choose another file" variant="secondary" onPress={() => setPhase({ name: "pick" })} />
          ) : (
            <>
              <Button
                label="Paste the text"
                onPress={() => {
                  setFrom("text");
                  setPhase({ name: "pick" });
                }}
              />
              <Button label="Go back" variant="secondary" onPress={() => setPhase({ name: "pick" })} />
            </>
          )}
        </View>
      ) : null}

      {phase.name === "review" ? (
        <View className="gap-6">
          <View className="gap-2">
            <Text variant="meta" tone="muted">
              {[
                SOURCE_LABEL[phase.file.kind],
                phase.file.kind === "pdf" || phase.file.kind === "pptx" ? `${phase.file.pageCount} ${phase.file.kind === "pptx" ? "slides" : "pages"}` : null,
                `${fmt(phase.file.totalWords)} words`,
                phase.file.usedOcr ? "read from a scan" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <TextField label="Lesson title" value={title} onChangeText={setTitle} maxLength={120} placeholder="e.g. Week 3: Chemical bonding" />
          </View>

          {phase.duplicate ? (
            <Banner
              icon={TriangleAlert}
              tone="warning"
              title="You've already added this"
              body={`It's in "${phase.duplicate.title}". Open that lesson to reuse its reviewer, or add it again as a new lesson.`}
              action={{ label: "Open existing lesson", onPress: () => router.replace({ pathname: "/lesson/[id]", params: { id: phase.duplicate!.id } }) }}
            />
          ) : null}
          {phase.file.parts.length > 1 ? (
            <Banner
              icon={FileUp}
              title={`This becomes ${phase.file.parts.length} lessons`}
              body="Each lesson holds up to 50 pages or 15,000 words, so reviewers stay focused and free AI limits go further."
            />
          ) : null}

          {aiOn ? (
            <Toggle
              label="Make it with AI"
              hint="Off: Basic mode. Cortexa makes a simple reviewer, cards and fill-in-the-blank questions on this phone, without AI."
              value={useAiChoice}
              onChange={setUseAiChoice}
            />
          ) : null}

          {aiOn && useAiChoice ? (
            <View className="gap-5 border-t border-hairline pt-5">
              <Text variant="heading">What to make</Text>
              <SegmentedControl
                label="Language"
                value={settings.language}
                onChange={(v) => set("language", v)}
                options={[
                  { value: "match", label: "Same as source" },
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
              {signedIn && phase.file.blob ? (
                <Toggle
                  label="Keep the original file"
                  hint="Off: only the text is kept and the file is discarded. On: a private copy is stored in your account."
                  value={keepOriginal}
                  onChange={setKeepOriginal}
                />
              ) : null}
              <Text variant="caption" tone="muted" className="max-w-measure">
                The text is sent to a free AI service, which may use it to improve its products. Don&rsquo;t add
                personal or sensitive documents.
              </Text>
            </View>
          ) : (
            <Banner
              icon={TriangleAlert}
              title="Basic mode"
              body={
                aiOn
                  ? "Cortexa makes a simple reviewer, cards and fill-in-the-blank questions on this phone. You can upgrade the lesson with AI later."
                  : ai === "not_configured"
                    ? "AI isn't set up here, so Cortexa makes a simple reviewer, cards and questions on this phone. Add your own free Gemini key in Settings to use AI."
                    : "Without AI, Cortexa makes a simple reviewer, cards and questions on this phone. Sign in, or add your own free Gemini key in Settings, to use AI."
              }
              action={!aiOn ? { label: "Add my own key", onPress: () => router.push("/settings") } : undefined}
            />
          )}

          <View className="gap-3 pb-4">
            <Button
              label={aiOn && useAiChoice ? (phase.file.parts.length > 1 ? "Make reviewers" : "Make reviewer") : phase.file.parts.length > 1 ? "Make basic lessons" : "Make basic lesson"}
              loading={saving}
              onPress={() => void save(phase.file)}
            />
            <Button label={from === "file" ? "Choose another file" : "Go back"} variant="secondary" disabled={saving} onPress={() => setPhase({ name: "pick" })} />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
