/**
 * Cortexa design tokens: the single source of truth for colour, type, space, shape, depth,
 * motion and interaction states.
 *
 * Direction: Minimalism & Swiss Style. Neutral grounds, near-black ink, one grotesk, flush-left
 * type on a grid, hairline rules instead of shadows, and one accent: biro blue.
 *
 * `tailwind.config.ts` imports this file, so classes such as `min-h-touch` or `duration-base`
 * come from here. `src/theme/global.css` repeats the colours (RGB channels, for alpha) and the
 * values plain CSS needs; `tests/unit/tokens.test.ts` fails if the two drift.
 */

export type ColorScheme = "light" | "dark";

export type Palette = {
  /** App background */
  paper: string;
  /** Raised surfaces: cards, sheets, side panel, tab bar */
  surface: string;
  /** Wells: inputs, meter tracks, skeletons */
  sunken: string;
  /** Primary text, and the heavy rule above a section */
  ink: string;
  /** Secondary text (≥ 4.5:1 on every ground) */
  muted: string;
  /** Tertiary text and icons (≥ 4.5:1 on paper and surface) */
  faint: string;
  /** Decorative borders and dividers */
  hairline: string;
  /** Edges that identify a control: inputs, switches (≥ 3:1) */
  outline: string;
  /** Biro blue: primary actions, focus, links */
  accent: string;
  /** Text/icons placed on the accent */
  onAccent: string;
  /** Soft accent wash for highlights */
  accentWash: string;
  /** State: accent fill under the pointer */
  accentHover: string;
  /** State: neutral fill under the pointer */
  hover: string;
  /** State: neutral fill while pressed */
  pressed: string;
  /** Dims the page behind sheets and the drawer (used at `states.scrimOpacity`) */
  scrim: string;
  success: string;
  warning: string;
  danger: string;
};

export const palettes: Record<ColorScheme, Palette> = {
  light: {
    paper: "#FAFAFA",
    surface: "#FFFFFF",
    sunken: "#F0F0F0",
    ink: "#0A0A0A",
    muted: "#525252",
    faint: "#6B6B6B",
    hairline: "#DEDEDE",
    outline: "#858585",
    accent: "#1F45D6",
    onAccent: "#FFFFFF",
    accentWash: "#E3E8FA",
    accentHover: "#1836AB",
    hover: "#F0F0F0",
    pressed: "#E4E4E4",
    scrim: "#000000",
    success: "#1D6B45",
    warning: "#8A5200",
    danger: "#B3261E",
  },
  dark: {
    paper: "#0A0A0A",
    surface: "#141414",
    sunken: "#212121",
    ink: "#F5F5F5",
    muted: "#A8A8A8",
    faint: "#8F8F8F",
    hairline: "#2E2E2E",
    outline: "#737373",
    accent: "#8AA4FF",
    onAccent: "#0B1020",
    accentWash: "#1C2540",
    accentHover: "#A9BCFF",
    hover: "#1F1F1F",
    pressed: "#2B2B2B",
    scrim: "#000000",
    success: "#5CC994",
    warning: "#E6A94A",
    danger: "#F07A70",
  },
};

/** White mark on a subject colour (every swatch is ≥ 3:1 with white, in both themes). */
export const ON_SWATCH = "#FFFFFF";

/** Font family names as registered with expo-font (see src/theme/fonts.ts). */
export const fontFamilies = {
  sans: "SchibstedGrotesk_400Regular",
  sansMedium: "SchibstedGrotesk_500Medium",
  sansSemibold: "SchibstedGrotesk_600SemiBold",
  sansItalic: "SchibstedGrotesk_400Regular_Italic",
  /** Code and one-time codes only */
  mono: "JetBrainsMono_500Medium",
} as const;

/** Type scale: [fontSize, lineHeight, letterSpacing] in px. Nothing is smaller than 12. */
export const typeScale = {
  /** The one number a screen is about */
  "metric-lg": [64, 64, -2],
  metric: [40, 44, -1],
  display: [34, 40, -0.8],
  title: [24, 32, -0.4],
  subtitle: [20, 28, -0.2],
  heading: [18, 24, -0.1],
  body: [16, 24, 0],
  reading: [18, 29, 0],
  label: [14, 20, 0],
  caption: [13, 18, 0],
  meta: [12, 16, 0],
} as const;

/** Named sizes on top of Tailwind's 4px scale (px). */
export const spacing = {
  /** Minimum touch target (WCAG 2.5.5 / Apple HIG) */
  touch: 44,
  /** Inputs, switches and list choices */
  field: 48,
  /** Two-line list rows */
  row: 64,
  /** Multi-line inputs */
  "area-sm": 72,
  area: 112,
  /** Page side margin: phone / docked layout */
  gutter: 20,
  "gutter-lg": 40,
  /** Space between dashboard sections */
  section: 40,
  /** Side panel: open and collapsed to icons */
  panel: 256,
  rail: 72,
} as const;

/** Content widths (px). `measure` is ~66 characters of reading text. */
export const widths = { measure: 640, app: 720, dashboard: 1120, dialog: 480, form: 420 } as const;

/** Window width from which the side panel docks and the bottom tabs go away (Tailwind's `lg`). */
export const DOCK_FROM = 1024;

export const radii = { sm: 2, md: 4, lg: 6, full: 999 } as const;

/** Flat by default. Only layers that float over the page (sheet, drawer) cast a shadow. */
export const shadows = { overlay: "0 8px 32px rgb(0 0 0 / 0.16)" } as const;

/** lucide icon sizes and stroke. */
export const icons = { sm: 16, md: 20, lg: 28, stroke: 1.75, strokeBold: 2.25 } as const;

/** Interaction states that are not a colour. */
export const states = { disabledOpacity: 0.5, dimmedOpacity: 0.55, scrimOpacity: 0.5, pressScale: 0.98, focusWidth: 2, focusOffset: 2 } as const;

/** Durations in ms. Things leave faster than they arrive. */
export const motion = {
  fast: 150,
  base: 200,
  exit: 200,
  /** Side panel and drawer */
  panel: 320,
  /** Flashcard turn */
  flip: 420,
  /** Presses, fades, colour */
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  /** Large surfaces: quick start, long settle */
  easingPanel: "cubic-bezier(0.32, 0.72, 0, 1)",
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
    ink: ["#0A0A0A", "#0A0A0A", "#0A0A0A", "#FFFFFF", "#FFFFFF"],
  },
  dark: {
    fill: ["#1E2647", "#2A3D82", "#3D5BC0", "#8AA4FF", "#BFCDFF"],
    ink: ["#F5F5F5", "#F5F5F5", "#F5F5F5", "#0A0A0A", "#0A0A0A"],
  },
} as const;

export function masteryBin(value: number): 0 | 1 | 2 | 3 | 4 {
  const i = masteryRamp.bins.findIndex((b) => value < b);
  return (i === -1 ? 4 : i) as 0 | 1 | 2 | 3 | 4;
}
