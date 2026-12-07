import { useSyncExternalStore } from "react";
import { Platform } from "react-native";

/** Browser online/offline signal (web). Native builds assume online; sync errors still show. */
export function isOnline(): boolean {
  return Platform.OS !== "web" || typeof navigator === "undefined" ? true : navigator.onLine;
}

function subscribe(fn: () => void) {
  if (Platform.OS !== "web" || typeof window === "undefined") return () => {};
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, () => true);
}

export function onReconnect(fn: () => void): () => void {
  if (Platform.OS !== "web" || typeof window === "undefined") return () => {};
  const visible = () => document.visibilityState === "visible" && fn();
  window.addEventListener("online", fn);
  document.addEventListener("visibilitychange", visible);
  return () => {
    window.removeEventListener("online", fn);
    document.removeEventListener("visibilitychange", visible);
  };
}
