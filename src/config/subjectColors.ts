/**
 * Subject folder colours. Chosen from the Okabe–Ito colour-blind-safe family, darkened where
 * needed for ≥ 3:1 contrast against paper. The colour is never the only cue: every folder
 * also shows its title, and the picker labels each swatch by name.
 */
export const SUBJECT_COLORS = [
  { hex: "#1F45D6", name: "Biro blue" },
  { hex: "#C2410C", name: "Vermilion" },
  { hex: "#00805C", name: "Bluish green" },
  { hex: "#A86B00", name: "Amber" },
  { hex: "#2B7BB9", name: "Sky" },
  { hex: "#A3392B", name: "Brick" },
  { hex: "#5C7A29", name: "Moss" },
  { hex: "#4A4F57", name: "Graphite" },
] as const;

export const DEFAULT_SUBJECT_COLOR = SUBJECT_COLORS[0].hex;

export function subjectColorName(hex: string): string {
  return SUBJECT_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase())?.name ?? "Custom";
}
