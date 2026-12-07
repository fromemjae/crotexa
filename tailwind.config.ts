import type { Config } from "tailwindcss";

// nativewind/preset ships CommonJS without module typings.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativewindPreset = require("nativewind/preset") as Config;

/** Colours resolve to the CSS variables in src/theme/global.css (mirrors src/theme/tokens.ts). */
const withAlpha = (name: string) => `rgb(var(--c-${name}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  presets: [nativewindPreset],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        paper: withAlpha("paper"),
        surface: withAlpha("surface"),
        sunken: withAlpha("sunken"),
        ink: withAlpha("ink"),
        muted: withAlpha("muted"),
        faint: withAlpha("faint"),
        hairline: withAlpha("hairline"),
        accent: withAlpha("accent"),
        "on-accent": withAlpha("on-accent"),
        "accent-wash": withAlpha("accent-wash"),
        success: withAlpha("success"),
        warning: withAlpha("warning"),
        danger: withAlpha("danger"),
      },
      fontFamily: {
        sans: ["SchibstedGrotesk_400Regular"],
        "sans-medium": ["SchibstedGrotesk_500Medium"],
        "sans-semibold": ["SchibstedGrotesk_600SemiBold"],
        serif: ["Newsreader_400Regular"],
        "serif-medium": ["Newsreader_500Medium"],
        "serif-italic": ["Newsreader_400Regular_Italic"],
        mono: ["JetBrainsMono_500Medium"],
      },
      fontSize: {
        display: ["34px", { lineHeight: "40px", letterSpacing: "-0.5px" }],
        title: ["26px", { lineHeight: "32px", letterSpacing: "-0.3px" }],
        heading: ["18px", { lineHeight: "24px" }],
        body: ["16px", { lineHeight: "24px" }],
        reading: ["18px", { lineHeight: "29px" }],
        label: ["14px", { lineHeight: "20px" }],
        caption: ["13px", { lineHeight: "18px" }],
        meta: ["11px", { lineHeight: "16px", letterSpacing: "0.6px" }],
      },
      borderRadius: { sm: "4px", md: "8px", lg: "12px" },
      maxWidth: { measure: "640px", app: "720px" },
    },
  },
  plugins: [],
};

export default config;
