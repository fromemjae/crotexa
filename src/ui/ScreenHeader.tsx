import { useRouter } from "expo-router";
import { ChevronLeft } from "@/ui/icons";
import type { ReactNode } from "react";
import { View } from "react-native";

import { cn } from "./cn";
import { IconButton } from "./IconButton";
import { usePanel } from "./panelContext";
import { Text } from "./Text";
import { usePageTitle } from "./usePageTitle";

/** Compact top bar for pushed screens: back, an eyebrow label, trailing actions. `title` names the browser tab (default: the eyebrow). */
export function ScreenHeader({ eyebrow, title = eyebrow, actions, backLabel = "Back" }: { eyebrow?: string; title?: string; actions?: ReactNode; backLabel?: string }) {
  const router = useRouter();
  const { docked } = usePanel();
  usePageTitle(title);
  return (
    <View className={cn("w-full max-w-app flex-row items-center justify-between py-1", docked ? "self-start px-7" : "self-center px-2")}>
      <View className="flex-1 flex-row items-center">
        <IconButton
          icon={ChevronLeft}
          label={backLabel}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        {eyebrow ? (
          <Text variant="meta" tone="muted" numberOfLines={1} className="shrink">
            {eyebrow}
          </Text>
        ) : null}
      </View>
      <View className="flex-row items-center gap-1">{actions}</View>
    </View>
  );
}
