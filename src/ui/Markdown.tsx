import { markdownToPlain } from "@/lib/markdown";

import { Text } from "./Text";

/** Native fallback: plain reading text (no HTML renderer outside the browser). */
export function Markdown({ source, label }: { source: string; label?: string }) {
  return (
    <Text variant="reading" accessibilityLabel={label} className="max-w-measure">
      {markdownToPlain(source)}
    </Text>
  );
}
