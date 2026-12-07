import { Platform } from "react-native";

/**
 * Asks the browser to keep IndexedDB under storage pressure (reduces iOS eviction; plan §11).
 * Safari grants it for installed Home Screen apps. Returns the resulting state.
 */
export async function requestPersistentStorage(): Promise<"persisted" | "best-effort" | "unsupported"> {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !navigator.storage?.persist) return "unsupported";
  try {
    if (await navigator.storage.persisted()) return "persisted";
    return (await navigator.storage.persist()) ? "persisted" : "best-effort";
  } catch {
    return "best-effort";
  }
}
