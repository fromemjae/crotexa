import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cn } from "./cn";
import { usePanel } from "./panelContext";

/**
 * Page frame: paper ground, safe-area top inset, one column capped at 720px (`wide`: 1120px
 * for the dashboard). Centred on its own, flush left beside the docked side panel.
 */
export function Screen({
  children,
  header,
  scroll = true,
  wide,
  className,
}: {
  children: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  wide?: boolean;
  className?: string;
}) {
  const insets = useSafeAreaInsets();
  const { docked } = usePanel();
  const body = (
    <View className={cn("w-full pb-10", wide ? "max-w-dashboard" : "max-w-app", docked ? "self-start px-gutter-lg" : "self-center px-gutter", className)}>
      {children}
    </View>
  );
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
