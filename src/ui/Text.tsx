import { Text as RNText, type TextProps } from "react-native";

import { cn } from "./cn";

/**
 * Typography roles. Serif (Newsreader) carries study content and big readouts; the grotesk
 * (Schibsted) carries interface text; mono carries small status metadata.
 */
export type TextVariant = "display" | "title" | "heading" | "body" | "reading" | "label" | "caption" | "meta";
export type TextTone = "ink" | "muted" | "faint" | "accent" | "danger" | "success" | "warning" | "on-accent";

const variantClass: Record<TextVariant, string> = {
  display: "font-serif text-display",
  title: "font-serif-medium text-title",
  heading: "font-sans-semibold text-heading",
  body: "font-sans text-body",
  reading: "font-serif text-reading",
  label: "font-sans-medium text-label",
  caption: "font-sans text-caption",
  meta: "font-mono text-meta uppercase",
};

const toneClass: Record<TextTone, string> = {
  ink: "text-ink",
  muted: "text-muted",
  faint: "text-faint",
  accent: "text-accent",
  danger: "text-danger",
  success: "text-success",
  warning: "text-warning",
  "on-accent": "text-on-accent",
};

const roleFor: Partial<Record<TextVariant, "header">> = { display: "header", title: "header", heading: "header" };

export function Text({
  variant = "body",
  tone = "ink",
  className,
  ...rest
}: TextProps & { variant?: TextVariant; tone?: TextTone; className?: string }) {
  return (
    <RNText
      role={roleFor[variant] === "header" ? "heading" : undefined}
      maxFontSizeMultiplier={1.6}
      className={cn(variantClass[variant], toneClass[tone], className)}
      {...rest}
    />
  );
}
