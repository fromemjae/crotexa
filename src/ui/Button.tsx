import type { ComponentType } from "react";
import { ActivityIndicator, Pressable, type PressableProps, View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";

import { cn } from "./cn";
import { Text } from "./Text";

type IconType = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const base =
  "min-h-[44px] flex-row items-center justify-center gap-2 rounded-md px-4 transition-all duration-150 active:scale-[0.98] disabled:opacity-50";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent hover:opacity-90",
  secondary: "border border-hairline bg-surface hover:border-faint hover:bg-sunken",
  ghost: "bg-transparent hover:bg-sunken",
  danger: "border border-danger/40 bg-surface hover:bg-danger/10",
};

/**
 * The one button pair: primary (filled biro) and secondary (hairline on surface), plus ghost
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
        {loading ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={18} color={fg} strokeWidth={2} /> : null}
      </View>
      <Text
        variant="label"
        className="text-[15px]"
        style={{ color: fg }}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}
