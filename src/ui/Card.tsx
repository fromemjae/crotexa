import { Pressable, type PressableProps, View, type ViewProps } from "react-native";

import { cn } from "./cn";

const surface = "rounded-lg border border-hairline bg-surface";

/** The one card style: hairline border on a flat surface, no drop shadow. */
export function Card({ className, ...rest }: ViewProps & { className?: string }) {
  return <View className={cn(surface, className)} {...rest} />;
}

/** A linked card: its rule turns to ink on hover and it fills on press. Nothing moves. */
export function PressableCard({ className, ...rest }: PressableProps & { className?: string }) {
  return (
    <Pressable
      role="link"
      className={cn(
        surface,
        "transition-colors duration-base hover:border-ink active:bg-pressed",
        className,
      )}
      {...rest}
    />
  );
}
