import { Pressable, View } from "react-native";

import { cn } from "./cn";
import { Text } from "./Text";

/** Labelled switch row; the whole row is the 44px+ target. */
export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      role="switch"
      aria-checked={value}
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onChange(!value)}
      className="min-h-[48px] flex-row items-center gap-4 disabled:opacity-50"
    >
      <View className="flex-1 gap-0.5">
        <Text variant="label">{label}</Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <View className={cn("h-7 w-12 justify-center rounded-full border px-0.5 transition-colors duration-150", value ? "border-accent bg-accent" : "border-hairline bg-sunken")}>
        <View className={cn("h-5.5 w-5.5 rounded-full bg-surface transition-transform duration-150", value && "translate-x-5")} style={{ width: 22, height: 22 }} />
      </View>
    </Pressable>
  );
}
