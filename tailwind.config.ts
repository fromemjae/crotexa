import type { Config } from "tailwindcss";

import { fontFamilies, motion, palettes, radii, shadows, spacing, states, typeScale, widths } from "./src/theme/tokens";

// nativewind/preset ships CommonJS without module typings.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nativewindPreset = require("nativewind/preset") as Config;

const px = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, `${v}px`]));
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Every value comes from src/theme/tokens.ts. Colours go through the CSS variables in global.css, so `.dark` switches them. */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  presets: [nativewindPreset],
  darkMode: "class",
  theme: {
    extend: {
      colors: Object.fromEntries(Object.keys(palettes.light).map((k) => [kebab(k), `rgb(var(--c-${kebab(k)}) / <alpha-value>)`])),
      fontFamily: Object.fromEntries(Object.entries(fontFamilies).map(([k, v]) => [kebab(k), [v]])),
      fontSize: Object.fromEntries(
        Object.entries(typeScale).map(([k, [size, lineHeight, tracking]]) => [k, [`${size}px`, { lineHeight: `${lineHeight}px`, letterSpacing: `${tracking}px` }]]),
      ),
      spacing: px(spacing),
      borderRadius: px(radii),
      maxWidth: px(widths),
      boxShadow: shadows,
      opacity: { disabled: String(states.disabledOpacity), scrim: String(states.scrimOpacity) },
      scale: { press: String(states.pressScale) },
      transitionDuration: { fast: `${motion.fast}ms`, base: `${motion.base}ms`, exit: `${motion.exit}ms`, panel: `${motion.panel}ms` },
      transitionTimingFunction: { DEFAULT: motion.easing, panel: motion.easingPanel },
      keyframes: {
        "drawer-in": { from: { transform: "translateX(-100%)" }, to: { transform: "translateX(0)" } },
        "drawer-out": { from: { transform: "translateX(0)" }, to: { transform: "translateX(-100%)" } },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "fade-out": { from: { opacity: "1" }, to: { opacity: "0" } },
      },
      animation: {
        "drawer-in": `drawer-in ${motion.panel}ms ${motion.easingPanel} both`,
        "drawer-out": `drawer-out ${motion.exit}ms ${motion.easing} both`,
        "fade-in": `fade-in ${motion.base}ms ${motion.easing} both`,
        "fade-out": `fade-out ${motion.exit}ms ${motion.easing} both`,
      },
    },
  },
  plugins: [],
};

export default config;
