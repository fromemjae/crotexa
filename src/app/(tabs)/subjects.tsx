import { useRouter } from "expo-router";

import { Plus, Search } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { PageHeader } from "@/features/shell/PageHeader";
import { SubjectCard } from "@/features/subjects/SubjectCard";
import { SubjectFormSheet } from "@/features/subjects/SubjectFormSheet";
import { useSubjectSummaries } from "@/features/subjects/useSubjects";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";

export default function SubjectsScreen() {
  const subjects = useSubjectSummaries();
  const router = useRouter();
  const [creating, setCreating] = useState(false);

  return (
    <Screen>
      <PageHeader
        title="Subjects"
        eyebrow={subjects ? `${subjects.length} ${subjects.length === 1 ? "folder" : "folders"}` : undefined}
        action={<Button label="New subject" icon={Plus} onPress={() => setCreating(true)} />}
      />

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
