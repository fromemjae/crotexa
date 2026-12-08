import { Platform } from "react-native";

import type { Reviewer } from "@/data/types";
import { safeFileName, saveTextFile } from "@/lib/platform/files";
import { renderMarkdown } from "@/lib/markdown";

/** Reviewer as Markdown, or printed / saved as PDF by the phone itself (plan §8.G: free, no server). */
export function reviewerMarkdown(title: string, r: Pick<Reviewer, "summary_markdown" | "key_terms_json">): string {
  const terms = r.key_terms_json.map((t) => `- **${t.term}**: ${t.definition}`).join("\n");
  return `# ${title}\n\n${r.summary_markdown.trim()}\n${terms ? `\n## Key terms\n\n${terms}\n` : ""}`;
}

export const saveReviewerFile = (title: string, r: Reviewer) => saveTextFile(`${safeFileName(title)}.md`, reviewerMarkdown(title, r), "text/markdown");

export function printReviewer(title: string, r: Reviewer): void {
  if (Platform.OS !== "web") return;
  document.getElementById("cx-print")?.remove();
  const page = document.createElement("div");
  page.id = "cx-print";
  const prose = document.createElement("div");
  prose.className = "cx-prose";
  prose.innerHTML = renderMarkdown(reviewerMarkdown(title, r)); // sanitised
  page.appendChild(prose);
  document.body.appendChild(page);
  document.body.classList.add("cx-printing");
  const oldTitle = document.title;
  document.title = title; // suggested PDF name
  const done = () => {
    document.body.classList.remove("cx-printing");
    document.title = oldTitle;
    page.remove();
  };
  // iOS returns from print() before the sheet closes, so clean up on the event, not after the call.
  window.addEventListener("afterprint", done, { once: true });
  window.print();
}
