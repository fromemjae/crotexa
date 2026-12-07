import type { ComponentType } from "react";
import { Pressable, type PressableProps } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";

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
        "h-11 w-11 items-center justify-center rounded-md transition-all duration-150 hover:bg-sunken active:scale-95",
        className,
      )}
      hitSlop={4}
      {...rest}
    >
      <Icon size={20} color={color} strokeWidth={1.75} />
    </Pressable>
  );
}
