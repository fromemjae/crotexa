import { Platform } from "react-native";

/**
 * Where is Cortexa running? (plan §8.H) iOS gives push and durable storage only to the Home
 * Screen app, and in-app browsers (Messenger, Instagram…) can't install it at all.
 */
export type InstallEnv = {
  platform: "ios" | "android" | "desktop";
  /** Name of the in-app browser, if any ("Messenger"). */
  inApp: string | null;
  /** Running as an installed app. */
  standalone: boolean;
};

const IN_APP: [RegExp, string][] = [
  [/FBAN\/Messenger|FB_IAB\/MESSENGER|MessengerForiOS/i, "Messenger"],
  [/FBAN|FBAV|FB_IAB/, "Facebook"],
  [/Instagram/, "Instagram"],
  [/TikTok|musical_ly|BytedanceWebview/i, "TikTok"],
  [/\bLine\//, "LINE"],
  [/Snapchat/, "Snapchat"],
  [/LinkedInApp/, "LinkedIn"],
  [/Twitter/, "X"],
  [/; wv\)/, "this app"],
];

export function detectInstallEnv(nav: { userAgent: string; maxTouchPoints?: number; standalone?: boolean }): InstallEnv {
  const ua = nav.userAgent;
  // iPadOS reports a Mac user agent; only the touch screen gives it away.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1);
  return {
    platform: ios ? "ios" : /Android/.test(ua) ? "android" : "desktop",
    inApp: IN_APP.find(([re]) => re.test(ua))?.[1] ?? null,
    standalone: Boolean(nav.standalone),
  };
}

export function installEnv(): InstallEnv {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return { platform: "desktop", inApp: null, standalone: true };
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  return detectInstallEnv({ userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, standalone });
}

/* Chrome and Edge offer a real install dialog, but only through an event fired early on. */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallPrompt | null = null;

export function captureInstallPrompt(): void {
  if (Platform.OS !== "web" || typeof window === "undefined") return;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
  });
}

/** Opens the browser's own install dialog. False when there is none (iOS): show the guide. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const p = deferred;
  deferred = null; // single use
  await p.prompt();
  return true;
}
