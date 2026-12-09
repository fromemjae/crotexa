import { View } from "react-native";

import { Markdown } from "@/ui/Markdown";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

export function LegalScreen({ title, source }: { title: string; source: string }) {
  return (
    <Screen header={<ScreenHeader title={title} />}>
      <View className="pb-6 pt-4">
        <Text variant="display">{title}</Text>
      </View>
      <Markdown source={source} label={title} />
    </Screen>
  );
}
