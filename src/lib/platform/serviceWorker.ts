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
