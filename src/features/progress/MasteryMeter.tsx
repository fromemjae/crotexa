import { View } from "react-native";

import { masteryBin, masteryRamp } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Text } from "@/ui/Text";

import { MIN_DATA_COPY, formatPct } from "./stats";

/** Mastery as a number first, with a thin meter in the mastery ramp. Null = not enough data. */
export function MasteryMeter({ value, label = "Mastery", compact = false }: { value: number | null; label?: string; compact?: boolean }) {
  const { scheme, colors } = useTheme();
  const ramp = masteryRamp[scheme === "dark" ? "dark" : "light"];
  if (value === null) {
    return compact ? (
      <Text variant="meta" tone="faint">
        Not enough data
      </Text>
    ) : (
      <View className="gap-1">
        <Text variant="meta" tone="muted">
          {label}
        </Text>
        <Text variant="caption" tone="muted" className="max-w-measure">
          {MIN_DATA_COPY}
        </Text>
      </View>
    );
  }
  return (
    <View className="gap-1.5" role="group" accessibilityLabel={`${label} ${formatPct(value)}`}>
      <View className="flex-row items-baseline justify-between gap-3">
        <Text variant="meta" tone="muted">
          {label}
        </Text>
        <Text variant={compact ? "label" : "title"} style={{ fontVariant: ["tabular-nums"] }}>
          {formatPct(value)}
        </Text>
      </View>
      <View className="h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: colors.sunken }}>
        <View className="h-full rounded-full" style={{ width: `${Math.max(2, value * 100)}%`, backgroundColor: ramp.fill[Math.max(3, masteryBin(value))] }} />
      </View>
    </View>
  );
}
