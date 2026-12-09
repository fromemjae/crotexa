import type { ComponentType } from "react";
import { View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";

import { Button } from "./Button";
import { cn } from "./cn";
import { Text } from "./Text";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Non-intrusive inline notice for fallback states (offline, queued, basic mode). */
export function Banner({
  icon: Icon,
  title,
  body,
  tone = "neutral",
  action,
  className,
}: {
  icon: IconType;
  title: string;
  body?: string;
  tone?: "neutral" | "warning" | "danger";
  action?: { label: string; onPress: () => void };
  className?: string;
}) {
  const { colors } = useTheme();
  const color = tone === "warning" ? colors.warning : tone === "danger" ? colors.danger : colors.muted;
  return (
    <View
      role="status"
      aria-live="polite"
      className={cn("flex-row gap-3 rounded-lg border border-hairline bg-surface p-3.5", className)}
    >
      <View className="pt-0.5">
        <Icon size={icons.md} color={color} strokeWidth={icons.stroke} />
      </View>
      <View className="flex-1 gap-0.5">
        <Text variant="label">{title}</Text>
        {body ? (
          <Text variant="caption" tone="muted">
            {body}
          </Text>
        ) : null}
        {action ? <Button label={action.label} variant="ghost" onPress={action.onPress} className="-ml-4 self-start" /> : null}
      </View>
    </View>
  );
}
