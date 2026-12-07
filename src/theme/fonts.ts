import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono";
import {
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
} from "@expo-google-fonts/newsreader";
import {
  SchibstedGrotesk_400Regular,
  SchibstedGrotesk_500Medium,
  SchibstedGrotesk_600SemiBold,
} from "@expo-google-fonts/schibsted-grotesk";

/**
 * Type pairing: Schibsted Grotesk (UI, a sturdy editorial neo-grotesk) + Newsreader
 * (academic serif for reviewers, key terms and mastery readouts) + JetBrains Mono (status
 * metadata). Fonts are bundled with the app, so they work offline and need no font CDN.
 */
export const appFonts = {
  SchibstedGrotesk_400Regular,
  SchibstedGrotesk_500Medium,
  SchibstedGrotesk_600SemiBold,
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
  JetBrainsMono_500Medium,
};
