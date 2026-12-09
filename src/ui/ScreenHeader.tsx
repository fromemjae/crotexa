import { useRouter } from "expo-router";
import { ChevronLeft } from "@/ui/icons";
import type { ReactNode } from "react";
import { View } from "react-native";

import { cn } from "./cn";
import { IconButton } from "./IconButton";
import { usePanel } from "./panelContext";
import { Text } from "./Text";

/** Compact top bar for pushed screens: back, an eyebrow label, trailing actions. */
export function ScreenHeader({ eyebrow, actions, backLabel = "Back" }: { eyebrow?: string; actions?: ReactNode; backLabel?: string }) {
  const router = useRouter();
  const { docked } = usePanel();
  return (
    <View className={cn("w-full max-w-app flex-row items-center justify-between py-1", docked ? "self-start px-7" : "self-center px-2")}>
      <View className="flex-row items-center">
        <IconButton
          icon={ChevronLeft}
          label={backLabel}
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        {eyebrow ? (
          <Text variant="meta" tone="muted" numberOfLines={1}>
            {eyebrow}
          </Text>
        ) : null}
      </View>
      <View className="flex-row items-center">{actions}</View>
    </View>
  );
}
