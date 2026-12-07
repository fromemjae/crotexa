import { Plus } from "@/ui/icons";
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
