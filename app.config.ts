import type { ExpoConfig } from "expo/config";

/**
 * Expo app config. Web is the primary target (installable PWA, static SPA export).
 * EXPO_BASE_URL lets the same build run from a sub-path (GitHub Pages backup host).
 */
const baseUrl = process.env.EXPO_BASE_URL ?? "";

const config: ExpoConfig = {
  name: "Cortexa",
  slug: "cortexa",
  scheme: "cortexa",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  ios: { supportsTablet: true },
  android: {
    adaptiveIcon: {
      backgroundColor: "#FAFAFA",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
  },
  web: {
    bundler: "metro",
    output: "single",
    favicon: "./assets/favicon.png",
    name: "Cortexa",
    shortName: "Cortexa",
    lang: "en",
    description: "Turn lecture files into reviewers, flashcards and quizzes, with per-lesson mastery tracking. Free.",
    themeColor: "#FAFAFA",
    backgroundColor: "#FAFAFA",
  },
  plugins: ["expo-router", "expo-font"],
  experiments: {
    typedRoutes: true,
    ...(baseUrl ? { baseUrl } : {}),
  },
};

export default config;
