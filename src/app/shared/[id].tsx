import { useLiveQuery } from "dexie-react-hooks";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { isBackendConfigured } from "@/config/env";
import { DEFAULT_SUBJECT_COLOR } from "@/config/subjectColors";
import { db, setMeta } from "@/data/local/db";
import { addDeck, addedLesson } from "@/data/repos/sharedDeck";
import { useAuth } from "@/features/auth/AuthProvider";
import { AFTER_SIGN_IN } from "@/features/auth/afterSignIn";
import { openSharedDeck, reportDeck, type SharedDeck } from "@/features/sharing/sharing";
import { telemetry } from "@/features/shell/telemetry";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { EmptyState } from "@/ui/EmptyState";
import { Check } from "@/ui/icons";
import { Markdown } from "@/ui/Markdown";
import { radioKeys } from "@/ui/radioKeys";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

const NEW = "new";
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** A classmate's shared lesson: look through it, then add a copy to your own library. */
export default function SharedDeckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useAuth();
  const router = useRouter();

  if (state !== "signed-in")
    return (
      <Screen header={<ScreenHeader eyebrow="Shared lesson" />}>
        <View className="pt-6">
          <EmptyState
            title="A classmate shared a lesson with you"
            body={isBackendConfigured ? "Sign in to see it and add a copy to your library. It's free." : "This copy of Cortexa isn't connected to a server, so shared links don't work here."}
            action={
              isBackendConfigured ? (
                <Button
                  label="Sign in to open it"
                  onPress={async () => {
                    await setMeta(AFTER_SIGN_IN, `/shared/${id}`);
                    router.push("/sign-in");
                  }}
                />
              ) : undefined
            }
          />
        </View>
      </Screen>
    );
  return <DeckView key={id} id={id} />;
}

function DeckView({ id }: { id: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [loaded, setLoaded] = useState<{ deck: SharedDeck | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [target, setTarget] = useState<string>(NEW);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reported, setReported] = useState(false);
  const subjects = useLiveQuery(() => db.subjects.orderBy("updated_at").reverse().toArray(), []);
  const already = useLiveQuery(() => addedLesson(id), [id]);

  useEffect(() => {
    let live = true;
    openSharedDeck(id).then(
      (deck) => live && setLoaded({ deck, error: null }),
      (e: Error) => live && setLoaded({ deck: null, error: e.message }),
    );
    return () => {
      live = false;
    };
  }, [id, attempt]);

  if (!loaded) return <Screen header={<ScreenHeader eyebrow="Shared lesson" />}>{null}</Screen>;
  if (!loaded.deck)
    return (
      <Screen header={<ScreenHeader eyebrow="Shared lesson" />}>
        <View className="pt-6">
          <EmptyState
            title={loaded.error ? "Couldn't open this lesson" : "This link doesn't work any more"}
            body={loaded.error ?? "It may have expired, or your classmate stopped sharing it. Ask them for a new link."}
            action={
              loaded.error ? (
                <Button
                  label="Try again"
                  onPress={() => {
                    setLoaded(null);
                    setAttempt((n) => n + 1);
                  }}
                />
              ) : undefined
            }
          />
        </View>
      </Screen>
    );

  const { title, deck, mine } = loaded.deck;
  const choices = [...(subjects ?? []).map((s) => ({ id: s.id, title: s.title })), { id: NEW, title: "A new subject, “Shared with me”" }];
  const keys = radioKeys(choices.findIndex((c) => c.id === target));
  const add = async () => {
    setBusy(true);
    const lessonId = await addDeck(id, title, deck, target === NEW ? { newSubject: "Shared with me", color: DEFAULT_SUBJECT_COLOR } : { subjectId: target });
    void telemetry.track("deck_added", { cards: deck.cards.length, questions: deck.questions.length });
    router.replace({ pathname: "/lesson/[id]", params: { id: lessonId } });
  };

  return (
    <Screen header={<ScreenHeader eyebrow="Shared lesson" />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="display">{title}</Text>
        <Text variant="meta" tone="muted">
          {[deck.reviewer ? "Reviewer" : null, plural(deck.cards.length, "card"), plural(deck.questions.length, "question")].filter(Boolean).join(" · ")}
        </Text>
      </View>

      <View className="gap-4 rounded-lg border border-hairline bg-surface p-5">
        {mine ? (
          <Text variant="body" tone="muted">
            This is your own shared lesson, as your classmates see it.
          </Text>
        ) : already ? (
          <>
            <Text variant="body">You&rsquo;ve added this to your library.</Text>
            <Button label="Open my copy" onPress={() => router.replace({ pathname: "/lesson/[id]", params: { id: already.id } })} />
          </>
        ) : (
          <>
            <Text variant="label">Add it to</Text>
            <View role="radiogroup" accessibilityLabel="Subject" className="border-t border-hairline" {...keys.group}>
              {choices.map((s, i) => (
                <Pressable key={s.id} {...keys.option(i)} role="radio" aria-checked={target === s.id} onPress={() => setTarget(s.id)} className="min-h-field flex-row items-center justify-between gap-3 border-b border-hairline py-3">
                  <Text variant="body" className="flex-1">
                    {s.title}
                  </Text>
                  {target === s.id ? <Check size={icons.md} color={colors.accent} strokeWidth={icons.strokeBold} /> : null}
                </Pressable>
              ))}
            </View>
            <Button label="Add to my library" loading={busy} onPress={() => void add()} />
            <Text variant="caption" tone="muted">
              You get your own copy to study and edit. Made by another student, so check it against your notes.
            </Text>
          </>
        )}
      </View>

      {deck.reviewer ? (
        <View className="mt-8">
          <Markdown source={deck.reviewer.markdown} label={`Reviewer for ${title}`} />
        </View>
      ) : null}
      {deck.cards.length ? (
        <View className="mt-8">
          <Text variant="heading" className="border-b border-hairline pb-2">
            Cards
          </Text>
          {deck.cards.slice(0, 5).map((c, i) => (
            <View key={i} className="gap-1 border-b border-hairline py-3">
              <Text variant="label">{c.front}</Text>
              <Text variant="caption" tone="muted">
                {c.back}
              </Text>
            </View>
          ))}
          {deck.cards.length > 5 ? (
            <Text variant="caption" tone="muted" className="pt-3">
              And {plural(deck.cards.length - 5, "more card")}.
            </Text>
          ) : null}
        </View>
      ) : null}

      {mine ? null : reported ? (
        <Text variant="caption" tone="muted" className="mt-8" role="status">
          Thanks. Your report was sent.
        </Text>
      ) : (
        <Button label="Report this lesson" variant="ghost" className="-ml-4 mt-8 self-start" onPress={() => setReporting(true)} />
      )}
      <ConfirmSheet
        open={reporting}
        onClose={() => setReporting(false)}
        title="Report this lesson?"
        description="Use this for personal information, harassment, exam leaks or copied material that shouldn't be shared. The owner isn't told who reported it."
        confirmLabel="Report lesson"
        onConfirm={async () => {
          await reportDeck(id, "Reported from the app").then(
            () => setReported(true),
            (e: Error) => setLoaded({ deck: null, error: e.message }),
          );
        }}
      />
    </Screen>
  );
}
