import type { ReactNode } from "react";
import { View } from "react-native";

import { Text } from "./Text";

/** Empty list: a serif line that says what goes here, one sentence of help, one action. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <View className="items-start gap-2 rounded-lg border border-dashed border-hairline px-5 py-8">
      <Text variant="heading" className="font-serif-medium text-[20px]">
        {title}
      </Text>
      <Text variant="body" tone="muted" className="max-w-measure">
        {body}
      </Text>
      {action ? <View className="mt-3">{action}</View> : null}
    </View>
  );
}
