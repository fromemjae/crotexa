import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { SUBJECT_COLORS } from "@/config/subjectColors";
import { hexToChannels, masteryRamp, motion, ON_SWATCH, palettes, radii, spacing, states, typeScale, widths } from "@/theme/tokens";

const css = readFileSync(new URL("../../src/theme/global.css", import.meta.url), "utf8");
const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  return css.slice(start, css.indexOf("}", start));
}

function luminance(hex: string) {
  const [r, g, b] = hexToChannels(hex).split(" ").map(Number).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

describe("design tokens", () => {
  it.each([
    ["light", ":root"],
    ["dark", ".dark:root"],
  ] as const)("global.css %s variables match tokens.ts", (scheme, selector) => {
    const b = block(selector);
    for (const [key, hex] of Object.entries(palettes[scheme])) expect(b).toContain(`--c-${kebab(key)}: ${hexToChannels(hex)};`);
  });

  it("global.css type, shape and motion values match tokens.ts", () => {
    const b = block(":root");
    for (const k of ["reading", "subtitle", "heading", "label"] as const) {
      expect(b).toContain(`--t-${k}: ${typeScale[k][0]}px;`);
      expect(b).toContain(`--t-${k}-lh: ${typeScale[k][1]}px;`);
    }
    expect(b).toContain(`--w-measure: ${widths.measure}px;`);
    expect(b).toContain(`--radius-sm: ${radii.sm}px;`);
    expect(b).toContain(`--radius-md: ${radii.md}px;`);
    expect(b).toContain(`--focus-width: ${states.focusWidth}px;`);
    expect(b).toContain(`--focus-offset: ${states.focusOffset}px;`);
    expect(b).toContain(`--dur-flip: ${motion.flip}ms;`);
    expect(b).toContain(`--ease-panel: ${motion.easingPanel};`);
  });

  it("the page colour before the app loads matches the tokens", () => {
    const html = readFileSync(new URL("../../public/index.html", import.meta.url), "utf8").toUpperCase();
    const manifest = readFileSync(new URL("../../public/manifest.webmanifest", import.meta.url), "utf8");
    for (const p of Object.values(palettes)) expect(html).toContain(`BACKGROUND: ${p.paper}`);
    expect(manifest).toContain(`"background_color": "${palettes.light.paper}"`);
  });

  it.each(["light", "dark"] as const)("%s palette meets WCAG AAA contrast", (scheme) => {
    const p = palettes[scheme];
    for (const ground of ["paper", "surface", "sunken", "hover", "pressed"] as const) {
      const bg = p[ground];
      expect(contrast(p.ink, bg), `ink on ${ground}`).toBeGreaterThanOrEqual(7);
      for (const tone of ["muted", "faint", "accent", "danger", "success", "warning"] as const) expect(contrast(p[tone], bg), `${tone} on ${ground}`).toBeGreaterThanOrEqual(7);
      expect(contrast(p.outline, bg), `outline on ${ground}`).toBeGreaterThanOrEqual(4);
    }
    expect(contrast(p.accent, p.accentWash), "accent on its wash").toBeGreaterThanOrEqual(7);
    for (const fill of [p.accent, p.accentHover]) expect(contrast(p.onAccent, fill)).toBeGreaterThanOrEqual(7);
    masteryRamp[scheme].fill.forEach((f, i) => expect(contrast(masteryRamp[scheme].ink[i]!, f), `mastery ${i}`).toBeGreaterThanOrEqual(7));
  });

  it("text and targets keep their minimum sizes", () => {
    for (const k of ["body", "reading", "label", "caption"] as const) expect(typeScale[k][0], k).toBeGreaterThanOrEqual(16);
    for (const [k, [size]] of Object.entries(typeScale)) expect(size, k).toBeGreaterThanOrEqual(14);
    expect(spacing.touch).toBeGreaterThanOrEqual(44);
    expect(states.focusWidth).toBeGreaterThanOrEqual(3);
  });

  it("subject colours stay visible on paper and carry white check marks", () => {
    for (const c of SUBJECT_COLORS) {
      expect(contrast(c.hex, palettes.light.paper), c.name).toBeGreaterThanOrEqual(3);
      expect(contrast(ON_SWATCH, c.hex), c.name).toBeGreaterThanOrEqual(3);
    }
  });
});
