import type { ReactNode } from "react";
import { View } from "react-native";

import { IconButton } from "@/ui/IconButton";
import { Menu } from "@/ui/icons";
import { usePanel } from "@/ui/panelContext";
import { Text } from "@/ui/Text";
import { usePageTitle } from "@/ui/usePageTitle";

/** Top of every tab screen: side panel button (when it isn't docked), small line, title, one action. */
export function PageHeader({ title, eyebrow, description, aside, action }: { title: string; eyebrow?: string; description?: string; aside?: ReactNode; action?: ReactNode }) {
  const { docked, openDrawer } = usePanel();
  usePageTitle(title);
  return (
    <View className="gap-2 pb-6 pt-4">
      <View className="min-h-touch flex-row items-center justify-between gap-3">
        <View className="flex-1 flex-row items-center gap-1">
          {docked ? null : <IconButton icon={Menu} label="Open side panel" aria-haspopup="dialog" className="-ml-3" onPress={openDrawer} />}
          {eyebrow ? (
            <Text variant="meta" tone="muted" numberOfLines={1} className="flex-1">
              {eyebrow}
            </Text>
          ) : null}
        </View>
        {aside ? <View>{aside}</View> : null}
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <Text variant="display">{title}</Text>
        {action}
      </View>
      {description ? (
        <Text variant="caption" tone="muted">
          {description}
        </Text>
      ) : null}
    </View>
  );
}
