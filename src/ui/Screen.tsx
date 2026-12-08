import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cn } from "./cn";

/**
 * Page frame: paper ground, safe-area top inset, centred column capped at 720px so tablet and
 * desktop keep a readable measure. Bottom padding clears the tab bar.
 */
export function Screen({
  children,
  header,
  scroll = true,
  className,
}: {
  children: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  className?: string;
}) {
  const insets = useSafeAreaInsets();
  const body = <View className={cn("w-full max-w-app self-center px-5 pb-10", className)}>{children}</View>;
  return (
    <View className="flex-1 bg-paper" style={{ paddingTop: insets.top }}>
      {header}
      {scroll ? (
        // tabIndex: keyboard users can scroll screens that are only text (WCAG 2.1.1).
        <ScrollView tabIndex={0} className="cx-scroll flex-1" contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      ) : (
        body
      )}
    </View>
  );
}
