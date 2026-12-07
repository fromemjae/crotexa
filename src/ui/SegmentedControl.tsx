import { Pressable, View } from "react-native";

import { cn } from "./cn";
import { Text } from "./Text";

/** Small exclusive choice (2-4 options) as a radio group. */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <View role="radiogroup" accessibilityLabel={label} className="flex-row rounded-md border border-hairline bg-sunken p-1">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            role="radio"
            aria-checked={selected}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            className={cn(
              "min-h-[40px] flex-1 items-center justify-center rounded-sm transition-colors duration-150",
              selected ? "border border-hairline bg-surface" : "hover:bg-surface/60",
            )}
          >
            <Text variant="label" tone={selected ? "ink" : "muted"}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
