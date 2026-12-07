/**
 * Cortexa design tokens: the single source of truth for colour, type, space and motion.
 *
 * Direction: "clean, sharp, academic". Warm paper + ink in light mode, deep slate in dark mode,
 * one accent: biro blue (ink on paper, the oldest study tool there is). No gradients, no violet.
 *
 * `src/theme/global.css` carries the same colours as CSS variables (RGB channels) so Tailwind
 * classes can use them with alpha; `tests/unit/tokens.test.ts` fails if the two drift.
 */

export type ColorScheme = "light" | "dark";

export type Palette = {
  /** App background: warm paper / deep slate */
  paper: string;
  /** Raised surfaces: cards, sheets, tab bar */
  surface: string;
  /** Recessed surfaces: inputs, wells, skeletons */
  sunken: string;
  /** Primary text */
  ink: string;
  /** Secondary text (≥ 4.5:1 on paper and surface) */
  muted: string;
  /** Tertiary text / icons, large or non-essential only (≥ 3:1) */
  faint: string;
  /** Hairline borders and dividers */
  hairline: string;
  /** Biro blue: primary actions, focus, links */
  accent: string;
  /** Text/icons placed on the accent */
  onAccent: string;
  /** Soft accent wash for selected states */
  accentWash: string;
  success: string;
  warning: string;
  danger: string;
};

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    paper: "#F6F3EC",
    surface: "#FCFBF8",
    sunken: "#EEEAE0",
    ink: "#16181D",
    muted: "#55585F",
    faint: "#8A8C92",
    hairline: "#DCD6C8",
    accent: "#1F45D6",
    onAccent: "#FFFFFF",
    accentWash: "#E3E8FA",
    success: "#1D6B45",
    warning: "#8A5200",
    danger: "#B3261E",
  },
  dark: {
    paper: "#111316",
    surface: "#191C21",
    sunken: "#0B0D0F",
    ink: "#ECEAE4",
    muted: "#A4A7AE",
    faint: "#71757D",
    hairline: "#2B2F36",
    accent: "#8AA4FF",
    onAccent: "#0B1020",
    accentWash: "#1C2540",
    success: "#5CC994",
    warning: "#E6A94A",
    danger: "#F07A70",
  },
};

/** Font family names as registered with expo-font (see src/theme/fonts.ts). */
export const fontFamilies = {
  sans: "SchibstedGrotesk_400Regular",
  sansMedium: "SchibstedGrotesk_500Medium",
  sansSemibold: "SchibstedGrotesk_600SemiBold",
  serif: "Newsreader_400Regular",
  serifMedium: "Newsreader_500Medium",
  serifItalic: "Newsreader_400Regular_Italic",
  mono: "JetBrainsMono_500Medium",
} as const;

/** Mobile-first type scale: [fontSize, lineHeight] in px. */
export const typeScale = {
  display: [34, 40],
  title: [26, 32],
  heading: [18, 24],
  body: [16, 24],
  reading: [18, 29],
  label: [14, 20],
  caption: [13, 18],
  meta: [11, 16],
} as const;

export const radii = { sm: 4, md: 8, lg: 12, full: 999 } as const;

/** Minimum touch target (WCAG 2.5.5 / Apple HIG). */
export const TAP_TARGET = 44;

/** Maximum reading measure for long-form text (~66 characters at body size). */
export const READING_MEASURE = 640;

export const motion = {
  fast: 120,
  base: 200,
  slow: 320,
  /** Standard ease-out used across press and sheet transitions */
  easing: "cubic-bezier(0.2, 0, 0, 1)",
} as const;

/** Converts "#RRGGBB" to "R G B" channels for CSS variables. */
export function hexToChannels(hex: string): string {
  const v = hex.replace("#", "");
  const n = parseInt(v, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/**
 * Sequential ramp for mastery / accuracy (heatmap cells, meters): one hue (the accent blue),
 * light→dark, re-anchored for dark mode. Checked with the dataviz validator: lightness is
 * monotone, single hue; every cell label meets WCAG 4.5:1 with its `ink`. Bins are fixed so a
 * colour always means the same accuracy band; cells always show their % as text too.
 */
export const masteryRamp = {
  bins: [0.4, 0.6, 0.75, 0.9] as const, // <40 · 40–60 · 60–75 · 75–90 · ≥90
  light: {
    fill: ["#E6EBFB", "#BCCAF4", "#9AAEEC", "#3F60D9", "#1F45D6"],
    ink: ["#16181D", "#16181D", "#16181D", "#FFFFFF", "#FFFFFF"],
  },
  dark: {
    fill: ["#1E2647", "#2A3D82", "#3D5BC0", "#8AA4FF", "#BFCDFF"],
    ink: ["#ECEAE4", "#ECEAE4", "#ECEAE4", "#111316", "#111316"],
  },
} as const;

export function masteryBin(value: number): 0 | 1 | 2 | 3 | 4 {
  const i = masteryRamp.bins.findIndex((b) => value < b);
  return (i === -1 ? 4 : i) as 0 | 1 | 2 | 3 | 4;
}
