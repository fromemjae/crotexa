import { useState, type ComponentType } from "react";
import { View } from "react-native";

import { installEnv, promptInstall } from "@/lib/platform/installEnv";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Button } from "@/ui/Button";
import { Check, Share, Smartphone, SquarePlus } from "@/ui/icons";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";

type Step = { icon: ComponentType<{ size?: number; color?: string; strokeWidth?: number }>; text: string };

const STEPS: Record<"ios" | "android" | "desktop", Step[]> = {
  ios: [
    { icon: Share, text: "Tap the Share button in Safari's toolbar. If you don't see it, tap the ••• menu first." },
    { icon: SquarePlus, text: "Scroll down and tap “Add to Home Screen”." },
    { icon: Check, text: "Tap Add, then open Cortexa from your Home Screen." },
  ],
  android: [
    { icon: SquarePlus, text: "Open the browser menu (⋮) and tap “Add to Home screen” or “Install app”." },
    { icon: Check, text: "Confirm, then open Cortexa from your Home screen." },
  ],
  desktop: [
    { icon: SquarePlus, text: "In Chrome or Edge, use the install icon in the address bar. In Safari, choose File, then Add to Dock." },
    { icon: Check, text: "Open Cortexa from your apps." },
  ],
};

/** Opens the browser's install dialog, or the step-by-step guide where there is none (iPhone). */
export function useInstall() {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  const env = installEnv();
  const start = async () => {
    if (!(await promptInstall())) setOpen(true);
  };
  const guide = (
    <Sheet open={open} onClose={() => setOpen(false)} title="Add Cortexa to your Home Screen" description="It opens full screen, works offline and can remind you to review.">
      {STEPS[env.platform].map((s, i) => (
        <View key={s.text} className="flex-row items-center gap-4">
          <View className="h-11 w-11 items-center justify-center rounded-md border border-hairline bg-sunken">
            <s.icon size={icons.md} color={colors.accent} strokeWidth={icons.stroke} />
          </View>
          <Text variant="body" className="flex-1">
            {i + 1}. {s.text}
          </Text>
        </View>
      ))}
      {env.platform === "ios" ? (
        <Text variant="caption" tone="muted">
          On iPhone, the Home Screen app keeps its own library. If you already added lessons here, sign in (or export a backup in Settings)
          so you can bring them with you.
        </Text>
      ) : null}
      <Button label="Got it" variant="secondary" onPress={() => setOpen(false)} fullWidth />
    </Sheet>
  );
  return { canInstall: !env.standalone && !env.inApp, start, guide };
}

/** Settings entry; hidden once installed. */
export function InstallRow() {
  const { canInstall, start, guide } = useInstall();
  if (!canInstall) return null;
  return (
    <View className="mb-8">
      <Button label="Add Cortexa to your Home Screen" icon={Smartphone} variant="secondary" fullWidth onPress={() => void start()} />
      {guide}
    </View>
  );
}
