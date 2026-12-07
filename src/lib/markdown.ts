import DOMPurify from "dompurify";
import { Marked } from "marked";

/**
 * Safe Markdown → HTML for AI reviewers (plan §13): AI output comes from untrusted files, so
 * raw HTML in the Markdown is shown as text (never parsed), images are dropped, links are
 * limited to http(s) and open in a new tab, and DOMPurify enforces a small tag allowlist.
 * Needs a DOM (web build, or jsdom in tests).
 */
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const marked = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html: ({ text }) => escapeHtml(text),
    image: ({ text }) => escapeHtml(text ?? ""),
  },
});

const ALLOWED_TAGS = ["h1", "h2", "h3", "h4", "p", "ul", "ol", "li", "strong", "em", "code", "pre", "blockquote", "hr", "br", "a", "table", "thead", "tbody", "tr", "th", "td", "del"];

let hooked = false;
function purifier() {
  if (!hooked) {
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        const href = node.getAttribute("href") ?? "";
        if (!/^https?:\/\//i.test(href)) node.removeAttribute("href");
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer nofollow");
      }
    });
    hooked = true;
  }
  return DOMPurify;
}

export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { async: false });
  return purifier().sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: ["href", "target", "rel"], ALLOW_DATA_ATTR: false });
}

/** Plain-text view of Markdown (native fallback, search, previews). */
export function markdownToPlain(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*/g, ""))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/^\s*[-*+]\s+/gm, "• ")
    .trim();
}
