import { View } from "react-native";

import { cn } from "./cn";
import { Text } from "./Text";

export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger";

const dot: Record<BadgeTone, string> = {
  neutral: "bg-faint",
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

/** Calm status chip: a small dot plus a short mono label. Colour is never the only cue. */
export function StatusBadge({ label, tone = "neutral", pulse, className }: { label: string; tone?: BadgeTone; pulse?: boolean; className?: string }) {
  return (
    <View
      accessibilityLabel={label}
      className={cn("flex-row items-center gap-1.5 self-start rounded-full border border-hairline bg-surface px-2.5 py-1", className)}
    >
      <View className={cn("h-1.5 w-1.5 rounded-full", dot[tone], pulse && "animate-pulse")} />
      <Text variant="meta" tone="muted">
        {label}
      </Text>
    </View>
  );
}
