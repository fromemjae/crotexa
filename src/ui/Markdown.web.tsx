import { useMemo } from "react";

import { renderMarkdown } from "@/lib/markdown";

/** Sanitised Markdown reader (web): marked → DOMPurify allowlist → .cx-prose styles. */
export function Markdown({ source, label }: { source: string; label?: string }) {
  const html = useMemo(() => renderMarkdown(source), [source]);
  return <div className="cx-prose" aria-label={label} dangerouslySetInnerHTML={{ __html: html }} />;
}
