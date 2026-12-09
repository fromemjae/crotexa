import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Line, Polyline, Text as SvgText } from "react-native-svg";

import { fontFamilies, typeScale } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { Text } from "@/ui/Text";

import type { TrendPoint } from "../stats";

const MODE_LABEL: Record<TrendPoint["mode"], string> = {
  lesson_instant: "Lesson quiz",
  lesson_exam: "Lesson exam",
  subject_exam: "Subject exam",
  weak_topics: "Weak topics",
};

/**
 * Score trend: one series (quiz %, oldest → newest), 2px line, 8px markers, recessive grid at
 * 0 / 50 / 75 / 100% (75% = the weak-topic line). Only the latest point is labelled; tap or hover any point for its readout.
 */
export function TrendChart({ points, height = 140 }: { points: TrendPoint[]; height?: number }) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(320);
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) {
    return (
      <Text variant="caption" tone="muted">
        Take two or more quizzes to see your trend.
      </Text>
    );
  }
  const pad = { l: 34, r: 40, t: 10, b: 10 };
  const x = (i: number) => pad.l + (i * (width - pad.l - pad.r)) / (points.length - 1);
  const y = (v: number) => pad.t + (1 - v) * (height - pad.t - pad.b);
  const last = points.length - 1;
  const sel = active ?? last;
  const p = points[sel]!;

  return (
    <View className="gap-2">
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} role="group" accessibilityLabel={`Quiz scores, oldest to newest: ${points.map((q) => `${Math.round(q.pct * 100)}%`).join(", ")}`}>
        <Svg width={width} height={height}>
          {[0, 0.5, 0.75, 1].map((g) => (
            <Line key={g} x1={pad.l} x2={width - pad.r} y1={y(g)} y2={y(g)} stroke={colors.hairline} strokeWidth={1} />
          ))}
          {[0, 0.5, 0.75, 1].map((g) => (
            <SvgText key={`t${g}`} x={pad.l - 6} y={y(g) + 4} fontSize={typeScale.meta[0]} fill={colors.faint} textAnchor="end" fontFamily={fontFamilies.sans}>
              {`${g * 100}`}
            </SvgText>
          ))}
          <Polyline points={points.map((q, i) => `${x(i)},${y(q.pct)}`).join(" ")} fill="none" stroke={colors.accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {points.map((q, i) => (
            <Circle key={q.at} cx={x(i)} cy={y(q.pct)} r={i === sel ? 5 : 4} fill={colors.accent} stroke={colors.surface} strokeWidth={2} />
          ))}
          <SvgText x={x(last) + 8} y={y(points[last]!.pct) + 4} fontSize={typeScale.meta[0]} fill={colors.ink} fontFamily={fontFamilies.sansMedium}>
            {`${Math.round(points[last]!.pct * 100)}%`}
          </SvgText>
        </Svg>
        {/* Hit targets wider than the marks: one column per point. */}
        <View className="absolute inset-0 flex-row" style={{ paddingLeft: pad.l - 12, paddingRight: pad.r - 12 }}>
          {points.map((q, i) => (
            <Pressable
              key={q.at}
              role="img"
              accessibilityLabel={`${MODE_LABEL[q.mode]}, ${new Date(q.at).toLocaleDateString()}: ${Math.round(q.pct * 100)}%`}
              onHoverIn={() => setActive(i)}
              onHoverOut={() => setActive(null)}
              onFocus={() => setActive(i)}
              onPress={() => setActive(i)}
              className="h-full flex-1"
            />
          ))}
        </View>
      </View>
      <Text variant="caption" tone="muted" aria-live="polite">
        {MODE_LABEL[p.mode]} · {new Date(p.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {Math.round(p.pct * 100)}%
      </Text>
    </View>
  );
}
