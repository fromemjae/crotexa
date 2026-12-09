import { useId } from "react";
import { Pressable, View } from "react-native";

import { cn } from "./cn";
import { Text } from "./Text";

/** Labelled switch row; the whole row is the target. */
export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <Pressable
      role="switch"
      aria-checked={value}
      accessibilityLabel={label}
      aria-describedby={hint ? `${id}-hint` : undefined}
      disabled={disabled}
      onPress={() => onChange(!value)}
      className="min-h-field flex-row items-center gap-4 disabled:opacity-disabled"
    >
      <View className="flex-1 gap-0.5">
        <Text variant="label">{label}</Text>
        {hint ? (
          <Text variant="caption" tone="muted" nativeID={`${id}-hint`}>
            {hint}
          </Text>
        ) : null}
      </View>
      <View className={cn("h-7 w-12 justify-center rounded-full border px-0.5 transition-colors duration-fast", value ? "border-accent bg-accent" : "border-outline bg-sunken")}>
        <View className={cn("h-5 w-5 rounded-full transition-transform duration-fast", value ? "translate-x-5 bg-on-accent" : "bg-outline")} />
      </View>
    </Pressable>
  );
}
