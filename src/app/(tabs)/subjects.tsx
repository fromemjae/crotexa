import { useRouter } from "expo-router";

import { Plus, Search } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { SubjectCard } from "@/features/subjects/SubjectCard";
import { SubjectFormSheet } from "@/features/subjects/SubjectFormSheet";
import { useSubjectSummaries } from "@/features/subjects/useSubjects";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

export default function SubjectsScreen() {
  const subjects = useSubjectSummaries();
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  return (
    <Screen>
      <View className="flex-row items-end justify-between gap-4 pb-6 pt-8">
        <View className="flex-1 gap-1">
          <Text variant="meta" tone="muted">
            {subjects ? `${subjects.length} ${subjects.length === 1 ? "folder" : "folders"}` : " "}
          </Text>
          <Text variant="display">Subjects</Text>
        </View>
        <Button label="New subject" icon={Plus} onPress={() => setCreating(true)} />
      </View>

      {subjects?.length ? (
        <Button label="Search your library" icon={Search} variant="secondary" className="mb-4 justify-start" onPress={() => router.push("/search")} />
      ) : null}

      <View className="gap-3">
        {subjects?.length === 0 ? (
          <EmptyState
            title="No subjects yet"
            body="Make one folder per course, then add a lesson for each lecture or chapter."
            action={<Button label="Create subject" icon={Plus} onPress={() => setCreating(true)} />}
          />
        ) : (
          subjects?.map((s) => <SubjectCard key={s.id} subject={s} />)
        )}
      </View>

      <SubjectFormSheet open={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}
