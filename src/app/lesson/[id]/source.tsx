import { useLiveQuery } from "dexie-react-hooks";
import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Linking, Platform, View } from "react-native";

import { db } from "@/data/local/db";
import { findQuote } from "@/study/sourceMatch";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { ExternalLink } from "@/ui/icons";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

/**
 * "View in source" (plan §8.E): the lesson's extracted text, scrolled to the passage a
 * question came from, with its quoted sentence highlighted.
 */
export default function SourceScreen() {
  const { id, chunk, question } = useLocalSearchParams<{ id: string; chunk?: string; question?: string }>();
  const data = useLiveQuery(async () => {
    if (!id) return null;
    const lesson = await db.lessons.get(id);
    if (!lesson) return null;
    const sources = await db.sources.where("lesson_id").equals(id).sortBy("created_at");
    const chunks = [];
    for (const s of sources) chunks.push(...(await db.source_chunks.where("source_id").equals(s.id).sortBy("chunk_index")));
    const q = question ? await db.questions.get(question) : undefined;
    return { lesson, chunks, quote: q?.source_quote ?? null, url: sources.find((s) => s.source_url)?.source_url ?? null };
  }, [id, question]);

  useEffect(() => {
    if (Platform.OS !== "web" || !data || !chunk) return;
    const t = setTimeout(() => {
      const el = document.getElementById(`chunk-${chunk}`);
      el?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      el?.focus({ preventScroll: true });
    }, 150);
    return () => clearTimeout(t);
  }, [data, chunk]);

  if (!data) return <Screen header={<ScreenHeader eyebrow="Source" />}>{null}</Screen>;
  const { lesson, chunks, quote, url } = data;

  return (
    <Screen header={<ScreenHeader eyebrow="Source" backLabel="Back to results" />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="title">{lesson.title}</Text>
        <Text variant="caption" tone="muted">
          The text Cortexa read. The highlighted passage is where the answer comes from.
        </Text>
        {url ? <Button label="Open the original" icon={ExternalLink} variant="ghost" className="-ml-4 self-start" onPress={() => void Linking.openURL(url)} /> : null}
      </View>
      {chunks.length === 0 ? (
        <EmptyState title="No source text" body="This lesson has no extracted text (it may have been made by hand)." />
      ) : (
        <View className="gap-7">
          {chunks.map((c) => {
            const target = c.id === chunk;
            const range = target ? findQuote(c.text, quote) : null;
            return (
              <View
                key={c.id}
                nativeID={`chunk-${c.id}`}
                tabIndex={target ? -1 : undefined}
                accessibilityLabel={target ? "Source passage for this question" : undefined}
                className={target ? "gap-2 rounded-r-md border-l-2 border-accent bg-accent/5 py-2 pl-4 pr-2 outline-none" : "gap-2"}
              >
                {c.heading ? <Text variant="heading">{c.heading}</Text> : null}
                <Text variant="reading" className="max-w-measure">
                  {range ? (
                    <>
                      {c.text.slice(0, range[0])}
                      <Text className="rounded-sm bg-accent/20 font-sans-semibold text-ink" accessibilityLabel={`Quoted: ${c.text.slice(range[0], range[1])}`}>
                        {c.text.slice(range[0], range[1])}
                      </Text>
                      {c.text.slice(range[1])}
                    </>
                  ) : (
                    c.text
                  )}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
