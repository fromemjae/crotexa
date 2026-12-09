import { Link } from "expo-router";
import { View } from "react-native";

import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";

export default function NotFound() {
  return (
    <Screen>
      <View className="gap-3 pt-16">
        <Text variant="meta" tone="muted">
          404
        </Text>
        <Text variant="display">This page isn&rsquo;t here.</Text>
        <Link href="/" className="mt-2 py-2.5">
          <Text variant="label" tone="accent">
            Go to Dashboard
          </Text>
        </Link>
      </View>
    </Screen>
  );
}
