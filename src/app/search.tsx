import { useLiveQuery } from "dexie-react-hooks";
import { Link, type Href } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, View } from "react-native";

import { searchLibrary, type SearchHit, type SearchKind } from "@/features/search/search";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

const GROUPS: { kind: SearchKind; title: string }[] = [
  { kind: "subject", title: "Subjects" },
  { kind: "lesson", title: "Lessons" },
  { kind: "reviewer", title: "Reviewers" },
  { kind: "flashcard", title: "Flashcards" },
  { kind: "question", title: "Questions" },
];

function hrefFor(h: SearchHit): Href {
  if (!h.lessonId) return { pathname: "/subject/[id]", params: { id: h.subjectId } };
  const params = { id: h.lessonId };
  switch (h.kind) {
    case "reviewer":
      return { pathname: "/lesson/[id]/reviewer", params };
    case "flashcard":
      return { pathname: "/lesson/[id]/cards", params };
    case "question":
      return { pathname: "/lesson/[id]/questions", params };
    default:
      return { pathname: "/lesson/[id]", params };
  }
}

export default function SearchScreen() {
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query);
  const hits = useLiveQuery(() => searchLibrary(q), [q]);
  const asked = q.trim().length > 1;

  return (
    <Screen header={<ScreenHeader eyebrow="Search" />}>
      <View className="pb-4 pt-4">
        <TextField label="Search your library" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} autoCapitalize="none" inputMode="search" returnKeyType="search" placeholder="A term, a topic, a lesson" />
      </View>
      <View aria-live="polite">
        {asked && hits ? (
          <Text variant="caption" tone="muted">
            {hits.length ? `${hits.length} ${hits.length === 1 ? "result" : "results"}` : `Nothing found for “${q.trim()}”. Try fewer or shorter words.`}
          </Text>
        ) : null}
      </View>
      {GROUPS.map(({ kind, title }) => {
        const group = hits?.filter((h) => h.kind === kind) ?? [];
        if (!group.length) return null;
        return (
          <View key={kind} className="mt-6">
            <Text variant="heading" className="border-b border-hairline pb-2">
              {title}
            </Text>
            {group.map((h) => (
              <Link key={h.id} href={hrefFor(h)} asChild>
                <Pressable role="link" className="min-h-field justify-center gap-0.5 border-b border-hairline py-3 hover:bg-hover">
                  <Text variant="label" numberOfLines={2}>
                    {h.title}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={2}>
                    {h.snippet}
                  </Text>
                </Pressable>
              </Link>
            ))}
          </View>
        );
      })}
    </Screen>
  );
}
