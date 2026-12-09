import { useId } from "react";
import { TextInput, type TextInputProps, View } from "react-native";

import { useTheme } from "@/theme/ThemeProvider";

import { cn } from "./cn";
import { Text } from "./Text";

/** Labelled input: visible label above, hint or error below (the error replaces the hint). */
export function TextField({
  label,
  hint,
  error,
  className,
  ...rest
}: TextInputProps & { label: string; hint?: string; error?: string | null; className?: string }) {
  const { colors } = useTheme();
  const id = useId();
  return (
    <View className="gap-1.5">
      <Text variant="label" tone="ink" nativeID={`${id}-label`}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        aria-labelledby={`${id}-label`}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${id}-help` : undefined}
        placeholderTextColor={colors.faint}
        className={cn(
          "min-h-field rounded-md border bg-surface px-3.5 font-sans text-body text-ink",
          error ? "border-danger" : "border-outline focus:border-accent",
          className,
        )}
        {...rest}
      />
      {error ? (
        <Text variant="caption" tone="danger" role="alert" nativeID={`${id}-help`}>
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="muted" nativeID={`${id}-help`}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
