import type { ReactNode } from "react";
import { View } from "react-native";

import { cn } from "./cn";
import { Text } from "./Text";

/** A labelled number under a rule. `lead` is for the one figure the screen is about. */
export function Metric({ label, value, caption, lead, children, className }: { label: string; value: number | undefined; caption?: string; lead?: boolean; children?: ReactNode; className?: string }) {
  return (
    <View className={cn("gap-1 border-t pt-3", lead ? "border-ink" : "border-hairline", className)}>
      <Text variant="meta" tone="muted">
        {label}
      </Text>
      <Text variant={lead ? "metric-lg" : "metric"} className="mt-auto">
        {value ?? "–"}
      </Text>
      {caption ? (
        <Text variant="caption" tone="muted">
          {caption}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
