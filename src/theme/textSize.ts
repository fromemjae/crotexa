import { Platform } from "react-native";

/** Text size for this device (plan §8.I "dynamic text"). Applied before first paint by public/index.html. */
export type TextSize = "standard" | "large" | "larger";
const STORAGE_KEY = "cortexa.textSize";

export function readTextSize(): TextSize {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return "standard";
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "large" || v === "larger" ? v : "standard";
}

export function setTextSize(size: TextSize): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  localStorage.setItem(STORAGE_KEY, size);
  if (size === "standard") document.documentElement.removeAttribute("data-text");
  else document.documentElement.setAttribute("data-text", size);
}
