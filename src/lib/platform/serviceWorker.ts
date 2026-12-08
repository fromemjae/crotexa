import { Platform } from "react-native";

/** Registers the offline service worker in production web builds only. */
export function registerServiceWorker(): void {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  if (process.env.NODE_ENV !== "production") return;
  const base = (process.env.EXPO_BASE_URL ?? "").replace(/\/$/, "");
  const register = () =>
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => {
      // Offline shell is an enhancement; the app still works online without it.
    });
  // Route chunks load lazily, often after `load` has fired: register at once in that case.
  if (document.readyState === "complete") void register();
  else window.addEventListener("load", () => void register(), { once: true });
}

/** A tapped notification asks the open app to show a screen (see src/sw/sw.ts). */
export function onNotificationOpen(open: (path: string) => void): () => void {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return () => undefined;
  const onMessage = (e: MessageEvent) => {
    const d = e.data as { type?: string; path?: string } | null;
    if (d?.type === "OPEN_URL" && typeof d.path === "string" && /^\/(?!\/)/.test(d.path)) open(d.path);
  };
  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}
