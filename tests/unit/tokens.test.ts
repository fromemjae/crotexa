import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { SUBJECT_COLORS } from "@/config/subjectColors";
import { hexToChannels, palettes, type Palette } from "@/theme/tokens";

const css = readFileSync(new URL("../../src/theme/global.css", import.meta.url), "utf8");
const cssVar: Record<keyof Palette, string> = {
  paper: "paper", surface: "surface", sunken: "sunken", ink: "ink", muted: "muted", faint: "faint",
  hairline: "hairline", accent: "accent", onAccent: "on-accent", accentWash: "accent-wash",
  success: "success", warning: "warning", danger: "danger",
};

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
    for (const [key, name] of Object.entries(cssVar)) {
      expect(b, `--c-${name}`).toContain(`--c-${name}: ${hexToChannels(palettes[scheme][key as keyof Palette])};`);
    }
  });

  it.each(["light", "dark"] as const)("%s palette meets WCAG contrast", (scheme) => {
    const p = palettes[scheme];
    for (const bg of [p.paper, p.surface]) {
      expect(contrast(p.ink, bg)).toBeGreaterThanOrEqual(7);
      expect(contrast(p.muted, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.accent, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.danger, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.success, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.warning, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(p.faint, bg)).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it("subject colours stay visible on paper and carry white check marks", () => {
    for (const c of SUBJECT_COLORS) {
      expect(contrast(c.hex, palettes.light.paper), c.name).toBeGreaterThanOrEqual(3);
      expect(contrast("#FFFFFF", c.hex), c.name).toBeGreaterThanOrEqual(3);
    }
  });
});
