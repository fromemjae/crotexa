import type { ComponentType } from "react";
import { ActivityIndicator, Pressable, type PressableProps, View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";

import { cn } from "./cn";
import { Text } from "./Text";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const base =
  "min-h-touch flex-row items-center justify-center gap-2 rounded-md px-4 py-2 transition-all duration-fast active:scale-press disabled:opacity-disabled";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent hover:bg-accent-hover",
  secondary: "border border-outline bg-surface hover:border-ink hover:bg-hover active:bg-pressed",
  ghost: "bg-transparent hover:bg-hover active:bg-pressed",
  danger: "border border-danger bg-surface hover:bg-danger/10",
};

/**
 * The one button pair: primary (filled biro) and secondary (outlined on surface), plus ghost
 * and danger variants of the same shape. Labels are a verb and an object ("Add lesson").
 */
export function Button({
  label,
  variant = "primary",
  icon: Icon,
  loading,
  fullWidth,
  className,
  disabled,
  ...rest
}: Omit<PressableProps, "children"> & {
  label: string;
  variant?: ButtonVariant;
  icon?: IconType;
  loading?: boolean;
  fullWidth?: boolean;
  className?: string;
}) {
  const { colors } = useTheme();
  const fg =
    variant === "primary" ? colors.onAccent : variant === "danger" ? colors.danger : variant === "ghost" ? colors.accent : colors.ink;
  return (
    <Pressable
      role="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
      disabled={disabled || loading}
      className={cn(base, variants[variant], fullWidth && "w-full", className)}
      {...rest}
    >
      <View className="h-5 w-5 items-center justify-center" style={{ display: loading || Icon ? "flex" : "none" }}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={icons.md} color={fg} strokeWidth={icons.stroke} /> : null}
      </View>
      <Text
        variant="label"
        className="shrink text-center" // long labels wrap when text is large; they are never cut off
        style={{ color: fg }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
