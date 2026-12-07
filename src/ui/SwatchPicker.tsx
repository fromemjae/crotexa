import { Check } from "@/ui/icons";
import { Pressable, View } from "react-native";

import { cn } from "./cn";

/** Colour choice as a labelled radio group; the check mark shows selection without colour. */
export function SwatchPicker({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { hex: string; name: string }[];
  onChange: (hex: string) => void;
}) {
  return (
    <View role="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2">
      {options.map((c) => {
        const selected = c.hex.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={c.hex}
            role="radio"
            aria-checked={selected}
            accessibilityLabel={c.name}
            onPress={() => onChange(c.hex)}
            className={cn(
              "h-11 w-11 items-center justify-center rounded-full border-2 transition-transform duration-150 hover:scale-105 active:scale-95",
              selected ? "border-ink" : "border-transparent",
            )}
          >
            <View className="h-8 w-8 items-center justify-center rounded-full" style={{ backgroundColor: c.hex }}>
              {selected ? <Check size={16} color="#FFFFFF" strokeWidth={2.5} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
