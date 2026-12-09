import { View } from "react-native";

import { cn } from "./cn";

/** Thin determinate progress rule (0–1), or an indeterminate shimmer when value is null. */
export function ProgressBar({ value, label, className }: { value: number | null; label: string; className?: string }) {
  const pct = value === null ? null : Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View
      role="progressbar"
      accessibilityLabel={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct ?? undefined}
      className={cn("h-1 w-full overflow-hidden rounded-full bg-sunken", className)}
    >
      <View
        className={cn("h-full rounded-full bg-accent transition-all duration-base", pct === null && "w-1/3 animate-pulse")}
        style={pct === null ? undefined : { width: `${pct}%` }}
      />
    </View>
  );
}
