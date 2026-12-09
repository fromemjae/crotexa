import { useState } from "react";
import { Pressable, View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { radii, states } from "@/theme/tokens";
import { Text } from "@/ui/Text";

import type { DayActivity } from "../stats";

/**
 * Last 7 days of study (cards reviewed + questions answered): one series, thin bars with 4px
 * rounded tops on a shared baseline, 2px gaps. Tap/hover a day for its numbers.
 */
export function WeekBars({ days, height = 96 }: { days: DayActivity[]; height?: number }) {
  const { colors } = useTheme();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.reviews + d.answers));
  const sel = days[active ?? days.length - 1]!;
  return (
    <View className="gap-2">
      <View className="flex-row items-end" style={{ height, gap: 2 }} role="group" accessibilityLabel={`Study activity, last 7 days: ${days.map((d) => d.reviews + d.answers).join(", ")}`}>
        {days.map((d, i) => {
          const v = d.reviews + d.answers;
          return (
            <Pressable
              key={d.key}
              role="img"
              accessibilityLabel={`${d.key}: ${d.reviews} cards reviewed, ${d.answers} questions answered`}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              onFocus={() => setActive(i)}
              onPress={() => setActive(i)}
              className="h-full flex-1 justify-end"
            >
              <View
                style={{
                  height: v ? Math.max(4, (v / max) * height) : 2,
                  backgroundColor: v ? colors.accent : colors.hairline,
                  opacity: active === null || active === i ? 1 : states.dimmedOpacity,
                  borderTopLeftRadius: v ? radii.md : 0,
                  borderTopRightRadius: v ? radii.md : 0,
                }}
              />
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row" style={{ gap: 2 }}>
        {days.map((d, i) => (
          <Text key={d.key} variant="meta" tone={i === days.length - 1 ? "ink" : "faint"} className="flex-1 text-center">
            {d.label}
          </Text>
        ))}
      </View>
      <Text variant="caption" tone="muted" aria-live="polite">
        {active === null ? "Today" : new Date(sel.key + "T12:00:00").toLocaleDateString(undefined, { weekday: "long" })}: {sel.reviews} cards reviewed · {sel.answers} questions answered
      </Text>
    </View>
  );
}
