import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Platform, Pressable, View } from "react-native";

import type { Flashcard } from "@/data/types";
import { useAiAvailability } from "@/features/generation/useAiAvailability";
import { useLessonData } from "@/features/lessons/useLessonData";
import { FlagSheet } from "@/features/study/FlagSheet";
import { FlashcardFormSheet } from "@/features/study/FlashcardFormSheet";
import { FlipCard } from "@/features/study/FlipCard";
import { unflagItem } from "@/features/study/itemActions";
import { useRegenerate } from "@/features/study/useRegenerate";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { IconButton } from "@/ui/IconButton";
import { ChevronLeft, ChevronRight, Flag, Pencil, Plus, RotateCcw, Shuffle, TriangleAlert } from "@/ui/icons";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { StatusBadge } from "@/ui/StatusBadge";
import { Text } from "@/ui/Text";

function shuffled<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function Face({ side, text, flagged }: { side: "Question" | "Answer"; text: string; flagged: boolean }) {
  return (
    <View className={`h-full w-full justify-between rounded-lg border p-6 ${side === "Answer" ? "border-accent/40 bg-surface" : "border-hairline bg-surface"}`}>
      <View className="flex-row items-center justify-between">
        <Text variant="meta" tone={side === "Answer" ? "accent" : "faint"}>
          {side}
        </Text>
        {flagged ? <StatusBadge label="Flagged" tone="danger" /> : null}
      </View>
      <Text variant={side === "Question" ? "title" : "reading"} className="text-center" style={side === "Question" ? { fontSize: 24, lineHeight: 32 } : undefined}>
        {text}
      </Text>
      <Text variant="caption" tone="faint" className="text-center">
        {side === "Question" ? "Tap to see the answer" : "Tap to see the question"}
      </Text>
    </View>
  );
}

/**
 * Flashcard deck (plan §8): tap or Space to flip, arrows to move, shuffle, and per-card
 * edit / flag / regenerate. Spaced-repetition rating arrives with the Phase 3 review queue.
 */
export default function CardsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLessonData(id);
  const ai = useAiAvailability();
  const regen = useRegenerate();
  const [order, setOrder] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [editing, setEditing] = useState<Flashcard | null | "new">(null);
  const [flagging, setFlagging] = useState<string | null>(null);

  const cards = useMemo(() => {
    const all = data?.cards ?? [];
    if (!order) return all;
    const byId = new Map(all.map((c) => [c.id, c]));
    const seen = order.map((i) => byId.get(i)).filter((c): c is Flashcard => Boolean(c));
    return [...seen, ...all.filter((c) => !order.includes(c.id))];
  }, [data?.cards, order]);
  const card = cards[Math.min(index, Math.max(0, cards.length - 1))];
  const count = cards.length;

  const go = useCallback(
    (d: number) => {
      if (!count) return;
      setFlipped(false);
      setIndex((i) => (i + d + count) % count);
    },
    [count],
  );

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable) || editing || flagging) return;
      if (e.key === " " || e.key === "Enter") {
        if (t?.getAttribute("role") === "button" && t.getAttribute("aria-label") !== "Flashcard") return;
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, editing, flagging]);

  if (!data) return <Screen header={<ScreenHeader />}>{null}</Screen>;
  const { lesson } = data;

  return (
    <Screen
      header={
        <ScreenHeader
          eyebrow="Flashcards"
          backLabel={`Back to ${lesson.title}`}
          actions={
            <>
              {count > 1 ? (
                <IconButton
                  icon={Shuffle}
                  label={order ? "Restore original order" : "Shuffle cards"}
                  tone={order ? "accent" : "ink"}
                  onPress={() => {
                    setOrder((o) => (o ? null : shuffled(cards.map((c) => c.id))));
                    setIndex(0);
                    setFlipped(false);
                  }}
                />
              ) : null}
              <IconButton icon={Plus} label="Add a card" onPress={() => setEditing("new")} />
            </>
          }
        />
      }
    >
      <View className="gap-1 pb-5 pt-4">
        <Text variant="title">{lesson.title}</Text>
        {count ? (
          <Text variant="meta" tone="muted" style={{ fontVariant: ["tabular-nums"] }} aria-live="polite">
            Card {Math.min(index, count - 1) + 1} of {count}
          </Text>
        ) : null}
      </View>

      {!card ? (
        <EmptyState title="No cards yet" body="Cards appear here once your reviewer is made. You can also write your own." action={<Button label="Add a card" icon={Plus} onPress={() => setEditing("new")} />} />
      ) : (
        <View className="gap-5">
          <Pressable
            role="button"
            accessibilityLabel="Flashcard"
            accessibilityHint={flipped ? "Shows the question" : "Shows the answer"}
            accessibilityValue={{ text: flipped ? `Answer: ${card.back_text}` : `Question: ${card.front_text}` }}
            onPress={() => setFlipped((f) => !f)}
            className="h-[380px] w-full"
          >
            <FlipCard flipped={flipped} front={<Face side="Question" text={card.front_text} flagged={card.flagged} />} back={<Face side="Answer" text={card.back_text} flagged={card.flagged} />} />
          </Pressable>

          <View className="flex-row items-center justify-between">
            <IconButton icon={ChevronLeft} label="Previous card" onPress={() => go(-1)} disabled={count < 2} className="border border-hairline" />
            <Button label={flipped ? "Show question" : "Show answer"} variant="secondary" icon={RotateCcw} onPress={() => setFlipped((f) => !f)} />
            <IconButton icon={ChevronRight} label="Next card" onPress={() => go(1)} disabled={count < 2} className="border border-hairline" />
          </View>

          {regen.error ? <Banner icon={TriangleAlert} tone="warning" title="Couldn't regenerate" body={regen.error} /> : null}

          <View className="flex-row flex-wrap gap-2 border-t border-hairline pt-4">
            <Button label="Edit" icon={Pencil} variant="ghost" onPress={() => setEditing(card)} />
            {card.flagged ? (
              <Button label="Unflag" icon={Flag} variant="ghost" onPress={() => void unflagItem("flashcard", card.id)} />
            ) : (
              <Button label="Flag" icon={Flag} variant="ghost" onPress={() => setFlagging(card.id)} />
            )}
            {card.source_chunk_id && ai === "ready" ? (
              <Button label="Regenerate" icon={RotateCcw} variant="ghost" loading={regen.busyId === card.id} onPress={() => void regen.run("flashcard", card.id)} />
            ) : null}
          </View>
          <Text variant="caption" tone="faint">
            Space flips · ← → move between cards
          </Text>
        </View>
      )}

      <FlashcardFormSheet open={editing !== null} onClose={() => setEditing(null)} lessonId={lesson.id} card={editing === "new" ? null : editing} />
      <FlagSheet open={flagging !== null} onClose={() => setFlagging(null)} itemType="flashcard" itemId={flagging} />
    </Screen>
  );
}
