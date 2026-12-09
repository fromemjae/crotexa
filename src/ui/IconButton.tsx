import type { ComponentType } from "react";
import { Pressable, type PressableProps } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";

import { cn } from "./cn";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/** Square 44px icon control. `label` is required: it is the screen-reader name. */
export function IconButton({
  icon: Icon,
  label,
  tone = "ink",
  className,
  ...rest
}: Omit<PressableProps, "children"> & { icon: IconType; label: string; tone?: "ink" | "muted" | "accent"; className?: string }) {
  const { colors } = useTheme();
  const color = tone === "accent" ? colors.accent : tone === "muted" ? colors.muted : colors.ink;
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      className={cn(
        "h-touch min-w-touch items-center justify-center rounded-md transition-all duration-fast hover:bg-hover active:bg-pressed active:scale-press",
        className,
      )}
      hitSlop={4}
      {...rest}
    >
      <Icon size={icons.md} color={color} strokeWidth={icons.stroke} />
    </Pressable>
  );
}
