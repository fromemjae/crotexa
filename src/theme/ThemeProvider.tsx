import { useColorScheme as useNativewindScheme } from "nativewind";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance, Platform } from "react-native";

import { palettes, type ColorScheme, type Palette } from "./tokens";

export type ThemePreference = "system" | "light" | "dark";

/** Must match the key read by the pre-paint script in public/index.html. */
const STORAGE_KEY = "cortexa.theme";

function readPreference(): ThemePreference {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return "system";
  const v = localStorage.getItem(STORAGE_KEY);
  return v === "light" || v === "dark" ? v : "system";
}

function resolve(pref: ThemePreference): ColorScheme {
  if (pref !== "system") return pref;
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

type ThemeContextValue = {
  preference: ThemePreference;
  scheme: ColorScheme;
  colors: Palette;
  setPreference: (p: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/**
 * Light (paper) / dark (slate) / system. NativeWind's class strategy toggles `.dark` on <html>
 * so the CSS variables in global.css switch; `colors` exposes the same values to JS (icons,
 * status bar, SVG charts).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPref] = useState<ThemePreference>(readPreference);
  const [systemTick, setSystemTick] = useState(0);
  const { setColorScheme } = useNativewindScheme();
  // systemTick re-resolves "system" after the OS appearance changes.
  const scheme = useMemo(() => resolve(preference), [preference, systemTick]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const sub = Appearance.addChangeListener(() => setSystemTick((t) => t + 1));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    setColorScheme(scheme);
    if (Platform.OS === "web" && typeof document !== "undefined") {
      document.documentElement.style.colorScheme = scheme;
      document.querySelector('meta[name="theme-color"]')?.setAttribute("content", palettes[scheme].paper);
    }
  }, [scheme, setColorScheme]);

  const setPreference = useCallback((p: ThemePreference) => {
    setPref(p);
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, p);
  }, []);

  const value = useMemo(
    () => ({ preference, scheme, colors: palettes[scheme], setPreference }),
    [preference, scheme, setPreference],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
