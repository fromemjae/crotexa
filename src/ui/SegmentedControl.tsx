import { Pressable, View } from "react-native";

import { cn } from "./cn";
import { radioKeys } from "./radioKeys";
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
  const keys = radioKeys(options.findIndex((o) => o.value === value));
  return (
    <View role="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-1 rounded-md border border-outline bg-surface p-1" {...keys.group}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            {...keys.option(i)}
            role="radio"
            aria-checked={selected}
            accessibilityLabel={o.label}
            onPress={() => onChange(o.value)}
            className={cn(
              "min-h-touch grow items-center justify-center rounded-sm px-3 transition-colors duration-fast",
              selected ? "bg-accent" : "hover:bg-hover active:bg-pressed",
            )}
          >
            <Text variant="label" tone={selected ? "on-accent" : "ink"}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
