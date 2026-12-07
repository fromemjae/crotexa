import { useState } from "react";
import { Pressable, View } from "react-native";

import { masteryBin, masteryRamp } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Text } from "@/ui/Text";

import type { LessonStats } from "../stats";

/**
 * Weakness heatmap (plan §8.F): one row per lesson, one cell per subtopic, filled by accuracy
 * on a single-hue ramp. Every cell prints its % (colour is never the only cue); hover, focus
 * or tap shows the exact figure and answer count underneath. "–" = no answers yet.
 */
export function Heatmap({ lessons }: { lessons: LessonStats[] }) {
  const { scheme, colors } = useTheme();
  const ramp = masteryRamp[scheme === "dark" ? "dark" : "light"];
  const [active, setActive] = useState<string | null>(null);
  const rows = lessons.filter((l) => l.subtopics.length);
  if (!rows.length) return null;

  const detail = (() => {
    for (const l of rows) for (const c of l.subtopics) if (`${l.lesson.id}:${c.subtopic}` === active) return { l, c };
    return null;
  })();

  return (
    <View className="gap-4">
      {rows.map((l) => (
        <View key={l.lesson.id} className="gap-2">
          <Text variant="label" numberOfLines={1}>
            {l.lesson.title}
          </Text>
          <View className="flex-row flex-wrap" style={{ gap: 2 }}>
            {l.subtopics.map((c) => {
              const key = `${l.lesson.id}:${c.subtopic}`;
              const bin = c.accuracy ? masteryBin(c.accuracy.accuracy) : null;
              const pct = c.accuracy ? `${Math.round(c.accuracy.accuracy * 100)}%` : "–";
              const label = c.accuracy
                ? `${c.subtopic}: ${pct} correct over ${c.accuracy.answers} answers${c.weak ? ", weak topic" : ""}`
                : `${c.subtopic}: no answers yet`;
              return (
                <Pressable
                  key={key}
                  accessibilityLabel={label}
                  onHoverIn={() => setActive(key)}
                  onHoverOut={() => setActive((a) => (a === key ? null : a))}
                  onFocus={() => setActive(key)}
                  onPress={() => setActive((a) => (a === key ? null : key))}
                  className="min-h-[52px] min-w-[96px] flex-1 justify-between rounded-[4px] px-2.5 py-2"
                  style={{
                    backgroundColor: bin === null ? colors.sunken : ramp.fill[bin],
                    borderWidth: 1,
                    borderColor: active === key ? colors.ink : bin === null || bin === 0 ? colors.hairline : "transparent",
                  }}
                >
                  <Text variant="caption" numberOfLines={1} style={{ color: bin === null ? colors.muted : ramp.ink[bin] }}>
                    {c.subtopic}
                  </Text>
                  <Text variant="label" style={{ color: bin === null ? colors.faint : ramp.ink[bin], fontVariant: ["tabular-nums"] }}>
                    {pct}
                    {c.weak ? " · weak" : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      <View className="min-h-[20px]" aria-live="polite">
        {detail?.c.accuracy ? (
          <Text variant="caption" tone="muted">
            {detail.c.subtopic} · {detail.l.lesson.title}: {Math.round(detail.c.accuracy.accuracy * 100)}% over the last {detail.c.accuracy.answers} answers (recent ones count more)
          </Text>
        ) : null}
      </View>

      <View className="flex-row items-center gap-2" accessibilityLabel="Colour key: lighter is lower accuracy, darker is higher">
        <Text variant="meta" tone="muted">
          Accuracy
        </Text>
        {ramp.fill.map((f, i) => (
          <View key={f} className="h-3 w-6 rounded-[2px]" style={{ backgroundColor: f, borderWidth: i === 0 ? 1 : 0, borderColor: colors.hairline }} />
        ))}
        <Text variant="meta" tone="muted">
          &lt;40 → 90%+
        </Text>
      </View>
    </View>
  );
}
