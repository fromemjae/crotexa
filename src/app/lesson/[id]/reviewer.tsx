import { useLiveQuery } from "dexie-react-hooks";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { db } from "@/data/local/db";
import type { Reviewer } from "@/data/types";
import { printReviewer, saveReviewerFile } from "@/features/lessons/exportReviewer";
import { useLessonData } from "@/features/lessons/useLessonData";
import { FlagSheet } from "@/features/study/FlagSheet";
import { editReviewer } from "@/features/study/itemActions";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { Download, Flag, Pencil, Printer, Share } from "@/ui/icons";
import { Markdown } from "@/ui/Markdown";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

/** Reviewer reader: sanitised Markdown on a reading measure, key terms, edit and flag. */
export default function ReviewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLessonData(id);
  const [editing, setEditing] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [exporting, setExporting] = useState(false);
  const chunks = useLiveQuery(async () => {
    if (!data || data.reviewer) return [];
    const all = [];
    for (const s of data.sources) all.push(...(await db.source_chunks.where("source_id").equals(s.id).sortBy("chunk_index")));
    return all;
  }, [data]);

  if (!data) return <Screen header={<ScreenHeader />}>{null}</Screen>;
  const { lesson, reviewer } = data;

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow="Reviewer"
          title={`Reviewer: ${lesson.title}`}
          backLabel={`Back to ${lesson.title}`}
          actions={
            reviewer ? (
              <>
                <IconButton icon={Share} label="Export reviewer" onPress={() => setExporting(true)} />
                <IconButton icon={Pencil} label="Edit reviewer" onPress={() => setEditing(true)} />
                <IconButton icon={Flag} label="Report a problem with this reviewer" tone="muted" onPress={() => setFlagging(true)} />
              </>
            ) : null
          }
        />
      }
    >
      <View className="gap-2 pb-6 pt-4">
        <Text variant="display">{lesson.title}</Text>
        {reviewer?.edited ? (
          <Text variant="meta" tone="muted">
            Edited by you
          </Text>
        ) : null}
      </View>

      {reviewer ? (
        <>
          <Markdown source={reviewer.summary_markdown} label={`Reviewer for ${lesson.title}`} />
          {reviewer.key_terms_json.length ? (
            <View className="mt-10 gap-4">
              <Text variant="heading">Key terms</Text>
              <View className="border-t border-hairline">
                {reviewer.key_terms_json.map((t) => (
                  <View key={t.term} className="gap-1 border-b border-hairline py-4">
                    <Text variant="reading" className="font-sans-semibold">
                      {t.term}
                    </Text>
                    <Text variant="body" tone="muted" className="max-w-measure">
                      {t.definition}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      ) : chunks && chunks.length ? (
        <View className="gap-6">
          <Text variant="caption" tone="muted" className="max-w-measure">
            No AI reviewer yet, so here is the text Cortexa read from your file, organised by its headings.
          </Text>
          {chunks.map((c) => (
            <View key={c.id} className="gap-2">
              {c.heading ? <Text variant="heading">{c.heading}</Text> : null}
              <Text variant="reading" className="max-w-measure">
                {c.text}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <EmptyState title="No reviewer yet" body="Add a file to this lesson's subject to make one." />
      )}

      {reviewer ? (
        <>
          <Sheet open={exporting} onClose={() => setExporting(false)} title="Export reviewer">
            <View className="gap-2">
              <Button
                label="Print or save as PDF"
                icon={Printer}
                fullWidth
                onPress={() => {
                  setExporting(false);
                  printReviewer(lesson.title, reviewer);
                }}
              />
              <Button
                label="Save as Markdown"
                icon={Download}
                variant="secondary"
                fullWidth
                onPress={() => {
                  setExporting(false);
                  void saveReviewerFile(lesson.title, reviewer);
                }}
              />
            </View>
            <Text variant="caption" tone="muted">
              To get a PDF on iPhone: choose Print, pinch the preview open, then Share and Save to Files.
            </Text>
          </Sheet>
          <ReviewerEditor open={editing} onClose={() => setEditing(false)} reviewer={reviewer} />
          <FlagSheet open={flagging} onClose={() => setFlagging(false)} itemType="reviewer" itemId={reviewer.id} />
        </>
      ) : null}
    </Screen>
  );
}

function ReviewerEditor({ open, onClose, reviewer }: { open: boolean; onClose: () => void; reviewer: Reviewer }) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit reviewer" description="Markdown: ## for headings, - for bullets, **bold** for key terms.">
      {open ? <EditorForm reviewer={reviewer} onClose={onClose} /> : null}
    </Sheet>
  );
}

function EditorForm({ reviewer, onClose }: { reviewer: Reviewer; onClose: () => void }) {
  const [text, setText] = useState(reviewer.summary_markdown);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <TextField label="Reviewer" value={text} onChangeText={setText} multiline className="h-[50vh] py-3 font-mono text-body" textAlignVertical="top" />
      <Button
        label="Save reviewer"
        disabled={!text.trim()}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          await editReviewer(reviewer.id, text);
          setBusy(false);
          onClose();
        }}
      />
    </>
  );
}
