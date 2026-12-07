import type { ReactNode } from "react";
import { View } from "react-native";

/** Native fallback: shows the current face (the web build has the 3D turn). */
export function FlipCard({ flipped, front, back }: { flipped: boolean; front: ReactNode; back: ReactNode }) {
  return <View className="h-full w-full">{flipped ? back : front}</View>;
}
