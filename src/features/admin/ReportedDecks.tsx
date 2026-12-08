import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { supabase } from "@/data/remote/supabase";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";

type Reported = { id: string; title: string; hidden: boolean; reports: number };

/** Shared lessons that students reported, waiting for a decision. Hidden ones are down already. */
export function ReportedDecks() {
  const router = useRouter();
  const [decks, setDecks] = useState<Reported[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void supabase?.rpc("admin_reported_decks").then(({ data }) => live && setDecks((data as Reported[] | null) ?? []));
    return () => {
      live = false;
    };
  }, [tick]);
  const decide = async (id: string, hide: boolean) => {
    await supabase?.rpc("admin_review_deck", { p_id: id, p_hide: hide });
    setTick((t) => t + 1);
  };
  if (!decks?.length) return null;
  return (
    <View className="mt-8 gap-3">
      <Text variant="heading">Reported shared lessons</Text>
      {decks.map((d) => (
        <Card key={d.id} className="gap-3 p-4">
          <View className="gap-0.5">
            <Text variant="label">{d.title}</Text>
            <Text variant="caption" tone="muted">
              {d.reports} {d.reports === 1 ? "report" : "reports"} · {d.hidden ? "hidden" : "still visible"}
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            <Button label="Look at it" variant="secondary" onPress={() => router.push({ pathname: "/shared/[id]", params: { id: d.id } })} />
            <Button label="Keep it up" variant="secondary" onPress={() => void decide(d.id, false)} />
            <Button label="Take it down" variant="danger" onPress={() => void decide(d.id, true)} />
          </View>
        </Card>
      ))}
    </View>
  );
}
