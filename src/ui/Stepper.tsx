import { View } from "react-native";

import { Minus, Plus } from "./icons";
import { IconButton } from "./IconButton";
import { Text } from "./Text";

/** Number input as − value + (44px targets), announced as an adjustable control. */
export function Stepper({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <View className="flex-row items-center justify-between gap-3">
      <Text variant="label">{label}</Text>
      <View
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max, now: value }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => set(value + (e.nativeEvent.actionName === "increment" ? step : -step))}
        className="flex-row items-center rounded-md border border-hairline bg-sunken"
      >
        <IconButton icon={Minus} label={`Fewer ${label.toLowerCase()}`} onPress={() => set(value - step)} disabled={value <= min} />
        <Text variant="label" className="w-9 text-center" style={{ fontVariant: ["tabular-nums"] }}>
          {value}
        </Text>
        <IconButton icon={Plus} label={`More ${label.toLowerCase()}`} onPress={() => set(value + step)} disabled={value >= max} />
      </View>
    </View>
  );
}
