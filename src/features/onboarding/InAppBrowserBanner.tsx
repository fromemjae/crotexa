import { useState } from "react";

import { installEnv } from "@/lib/platform/installEnv";
import { Banner } from "@/ui/Banner";
import { Copy } from "@/ui/icons";

export const isInAppBrowser = () => installEnv().inApp !== null;

/** Opened from a chat or feed (plan §8.H): those browsers can't install the app and may erase its data. */
export function InAppBrowserBanner() {
  const env = installEnv();
  const [copied, setCopied] = useState(false);
  const browser = env.platform === "ios" ? "Safari" : "Chrome";
  return (
    <Banner
      icon={Copy}
      tone="warning"
      title={`Open in ${browser}`}
      body={
        copied
          ? `Link copied. Open ${browser} and paste it in the address bar.`
          : `You're inside ${env.inApp}'s browser, which can't install Cortexa and may erase what you save. Use its menu to open this page in ${browser}, or copy the link.`
      }
      action={{ label: "Copy link", onPress: () => void navigator.clipboard.writeText(window.location.origin + (process.env.EXPO_BASE_URL ?? "")).then(() => setCopied(true), () => undefined) }}
    />
  );
}
