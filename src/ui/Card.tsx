import { Pressable, type PressableProps, View, type ViewProps } from "react-native";

import { cn } from "./cn";

const surface = "rounded-lg border border-hairline bg-surface";

/** The one card style: hairline border on a raised paper surface, no drop shadow. */
export function Card({ className, ...rest }: ViewProps & { className?: string }) {
  return <View className={cn(surface, className)} {...rest} />;
}

/** A linked card: lifts 2px and darkens its hairline on hover, settles on press. */
export function PressableCard({ className, ...rest }: PressableProps & { className?: string }) {
  return (
    <Pressable
      role="link"
      className={cn(
        surface,
        "transition-all duration-200 hover:-translate-y-0.5 hover:border-faint active:translate-y-0 active:scale-[0.99]",
        className,
      )}
      {...rest}
    />
  );
}
