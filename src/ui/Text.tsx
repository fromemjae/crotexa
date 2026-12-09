import { Text as RNText, type TextProps } from "react-native";

import { cn } from "./cn";

/**
 * Typography roles: one grotesk, with size and weight as the only hierarchy. `metric` roles are
 * for numbers (equal-width digits); `reading` is long-form study text.
 */
export type TextVariant = "metric-lg" | "metric" | "display" | "title" | "subtitle" | "heading" | "body" | "reading" | "label" | "caption" | "meta";
export type TextTone = "ink" | "muted" | "faint" | "accent" | "danger" | "success" | "warning" | "on-accent";

const variantClass: Record<TextVariant, string> = {
  "metric-lg": "font-sans-semibold text-metric-lg tabular-nums",
  metric: "font-sans-semibold text-metric tabular-nums",
  display: "font-sans-semibold text-display",
  title: "font-sans-semibold text-title",
  subtitle: "font-sans-semibold text-subtitle",
  heading: "font-sans-semibold text-heading",
  body: "font-sans text-body",
  reading: "font-sans text-reading",
  label: "font-sans-medium text-label",
  caption: "font-sans text-caption",
  meta: "font-sans-medium text-meta",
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

const headings: readonly TextVariant[] = ["metric-lg", "metric", "display", "title", "subtitle", "heading"];

export function Text({
  variant = "body",
  tone = "ink",
  className,
  ...rest
}: TextProps & { variant?: TextVariant; tone?: TextTone; className?: string }) {
  return (
    <RNText
      role={headings.includes(variant) ? "heading" : undefined}
      maxFontSizeMultiplier={1.6}
      className={cn(variantClass[variant], toneClass[tone], className)}
      {...rest}
    />
  );
}
