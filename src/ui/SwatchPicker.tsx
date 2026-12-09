import { Check } from "@/ui/icons";
import { Pressable, View } from "react-native";

import { icons, ON_SWATCH } from "@/theme/tokens";

import { cn } from "./cn";
import { radioKeys } from "./radioKeys";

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
  const keys = radioKeys(options.findIndex((c) => c.hex.toLowerCase() === value.toLowerCase()));
  return (
    <View role="radiogroup" accessibilityLabel={label} className="flex-row flex-wrap gap-2" {...keys.group}>
      {options.map((c, i) => {
        const selected = c.hex.toLowerCase() === value.toLowerCase();
        return (
          <Pressable
            key={c.hex}
            {...keys.option(i)}
            role="radio"
            aria-checked={selected}
            accessibilityLabel={c.name}
            onPress={() => onChange(c.hex)}
            className={cn(
              "h-touch w-touch items-center justify-center rounded-full border-2 transition duration-fast active:scale-press",
              selected ? "border-ink" : "border-transparent hover:border-outline",
            )}
          >
            <View className="h-8 w-8 items-center justify-center rounded-full" style={{ backgroundColor: c.hex }}>
              {selected ? <Check size={icons.sm} color={ON_SWATCH} strokeWidth={icons.strokeBold} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
