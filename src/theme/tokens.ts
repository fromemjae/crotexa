/**
 * Cortexa design tokens: the single source of truth for colour, type, space, shape, depth,
 * motion and interaction states.
 *
 * Direction: Accessible & Ethical, on the app's Swiss grid. All text is ≥ 7:1 (WCAG AAA) on every
 * ground, sentences are 16px or larger, targets are 48px, focus is a 3px ring, and no state is
 * shown by colour alone. One grotesk, flush-left type, hairline rules, one accent: biro blue.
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
  /** Secondary text (≥ 7:1 on every ground) */
  muted: string;
  /** Tertiary text and icons (≥ 7:1 on every ground) */
  faint: string;
  /** Decorative borders and dividers */
  hairline: string;
  /** Edges that identify a control: inputs, switches, buttons (≥ 4:1) */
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
    muted: "#3D3D3D",
    faint: "#474747",
    hairline: "#D0D0D0",
    outline: "#6B6B6B",
    accent: "#1735A8",
    onAccent: "#FFFFFF",
    accentWash: "#E3E8FA",
    accentHover: "#10267A",
    hover: "#F0F0F0",
    pressed: "#E4E4E4",
    scrim: "#000000",
    success: "#0F5132",
    warning: "#653C00",
    danger: "#8F1A14",
  },
  dark: {
    paper: "#0A0A0A",
    surface: "#141414",
    sunken: "#212121",
    ink: "#F5F5F5",
    muted: "#C7C7C7",
    faint: "#B8B8B8",
    hairline: "#3A3A3A",
    outline: "#8F8F8F",
    accent: "#A9BCFF",
    onAccent: "#0B1020",
    accentWash: "#1C2540",
    accentHover: "#C7D3FF",
    hover: "#1F1F1F",
    pressed: "#2B2B2B",
    scrim: "#000000",
    success: "#6FD6A3",
    warning: "#EDB75F",
    danger: "#FFA199",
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

/** Type scale: [fontSize, lineHeight, letterSpacing] in px. Sentences are 16 or larger; nothing is under 14. */
export const typeScale = {
  /** The one number a screen is about */
  "metric-lg": [64, 64, -2],
  metric: [40, 44, -1],
  display: [34, 40, -0.8],
  title: [26, 34, -0.4],
  subtitle: [22, 30, -0.2],
  heading: [20, 28, -0.1],
  body: [17, 26, 0],
  reading: [19, 31, 0],
  label: [16, 24, 0],
  caption: [16, 24, 0],
  /** Short tags only: badges, tab labels, chart axes */
  meta: [14, 20, 0],
} as const;

/** Named sizes on top of Tailwind's 4px scale (px). */
export const spacing = {
  /** Minimum touch target (above the 44 of WCAG 2.5.5 and Apple HIG) */
  touch: 48,
  /** Inputs, switches and list choices */
  field: 52,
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

export const radii = { sm: 4, md: 8, lg: 12, full: 999 } as const;

/** Flat by default. Only layers that float over the page (sheet, drawer) cast a shadow. */
export const shadows = { overlay: "0 8px 32px rgb(0 0 0 / 0.16)" } as const;

/** lucide icon sizes and stroke. */
export const icons = { sm: 16, md: 20, lg: 28, stroke: 1.75, strokeBold: 2.25 } as const;

/** Interaction states that are not a colour. */
export const states = { disabledOpacity: 0.5, dimmedOpacity: 0.55, scrimOpacity: 0.5, pressScale: 0.98, focusWidth: 3, focusOffset: 2 } as const;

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
 * monotone, single hue; every cell label meets WCAG 7:1 with its `ink`. Bins are fixed so a
 * colour always means the same accuracy band; cells always show their % as text too.
 */
export const masteryRamp = {
  bins: [0.4, 0.6, 0.75, 0.9] as const, // <40 · 40–60 · 60–75 · 75–90 · ≥90
  light: {
    fill: ["#E6EBFB", "#BCCAF4", "#9AAEEC", "#2A49B8", "#10267A"],
    ink: ["#0A0A0A", "#0A0A0A", "#0A0A0A", "#FFFFFF", "#FFFFFF"],
  },
  dark: {
    fill: ["#1E2647", "#2A3D82", "#2F4A9C", "#8AA4FF", "#BFCDFF"],
    ink: ["#F5F5F5", "#F5F5F5", "#F5F5F5", "#0A0A0A", "#0A0A0A"],
  },
} as const;

export function masteryBin(value: number): 0 | 1 | 2 | 3 | 4 {
  const i = masteryRamp.bins.findIndex((b) => value < b);
  return (i === -1 ? 4 : i) as 0 | 1 | 2 | 3 | 4;
}
