import { normalizeText, countWords } from "../text";
import type { Block } from "../types";
import { textToBlocks } from "./plainText";

/**
 * Web page → title + blocks, on the phone. The HTML is parsed with DOMParser, which never runs
 * scripts or loads images, and only its text is kept. Finds the article (an <article>/<main>, or the
 * element holding most of the paragraphs) and drops menus, comments, footnote marks and ads.
 */
const JUNK_TAGS = "script,style,noscript,template,svg,math annotation,iframe,object,form,button,input,select,nav,footer,aside,audio,video,[hidden],[aria-hidden=true],[role=navigation],[role=banner],[role=contentinfo],[role=complementary],[role=dialog],[role=search]";
const JUNK_NAMES = /(^|[-_ ])(comments?|share|sharing|social|related|recommended|promo|newsletter|subscribe|cookies?|sidebar|breadcrumbs?|advert\w*|ads?|reference|reflist|references|navbox|editsection|toc|infobox|metadata|hatnote|catlinks|languages?|lang-btn|noprint|popup|modal)($|[-_ ])/i;
const BLOCKS = "h1,h2,h3,h4,h5,h6,p,li,blockquote,pre,dt,dd,td,th";

const textLength = (el: Element) => (el.textContent ?? "").replace(/\s+/g, " ").length;

function findArticle(doc: Document): Element {
  const paragraphs = (el: Element) => [...el.querySelectorAll("p")].reduce((n, p) => n + textLength(p), 0);
  const named = [...doc.querySelectorAll("article,main,[role=main]")].map((el) => ({ el, n: paragraphs(el) })).sort((a, b) => b.n - a.n)[0];
  const total = paragraphs(doc.body);
  if (named && named.n > 200 && named.n > total * 0.4) return named.el;
  const score = new Map<Element, number>();
  for (const p of doc.querySelectorAll("p")) {
    const n = textLength(p);
    if (n < 60 || !p.parentElement) continue;
    score.set(p.parentElement, (score.get(p.parentElement) ?? 0) + n);
    const up = p.parentElement.parentElement;
    if (up) score.set(up, (score.get(up) ?? 0) + n / 2);
  }
  return [...score].sort((a, b) => b[1] - a[1])[0]?.[0] ?? doc.body;
}

/** An element's own text, without the blocks nested inside it (they are read on their own). */
function ownText(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll(BLOCKS).forEach((b) => b.remove());
  copy.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
  const raw = copy.textContent ?? "";
  return normalizeText(el.tagName === "PRE" ? raw : raw.replace(/[ \t]*\n[ \t]*/g, copy.innerHTML.includes("\n") ? " " : "\n"));
}

export function extractArticle(html: string): { title: string; blocks: Block[] } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const h1 = normalizeText(doc.querySelector("h1")?.textContent ?? "");
  const named = normalizeText(doc.querySelector('meta[property="og:title"]')?.getAttribute("content") || doc.title || "");
  const title = h1 && (!named || (named.startsWith(h1) && /^\s*[-–—|·:]\s/.test(named.slice(h1.length)))) ? h1 : named; // "Osmosis - Wikipedia" → "Osmosis"
  doc.querySelectorAll(JUNK_TAGS).forEach((el) => el.remove());
  const all = textLength(doc.body);
  for (const el of doc.body.querySelectorAll("[class],[id]")) {
    // A wrapper called "has-sidebar" may hold the whole article: only small parts are junk.
    if (JUNK_NAMES.test(`${el.getAttribute("class") ?? ""} ${el.id}`) && textLength(el) < all * 0.4) el.remove();
  }
  // Lists that are nothing but links are menus (languages, categories, "see also").
  for (const list of doc.body.querySelectorAll("ul,ol")) {
    const links = [...list.querySelectorAll("a")];
    if (links.length >= 5 && links.reduce((n, l) => n + textLength(l), 0) > textLength(list) * 0.8) list.remove();
  }
  const root = findArticle(doc);
  const blocks: Block[] = [];
  for (const el of root.querySelectorAll(BLOCKS)) {
    const text = ownText(el);
    if (!text) continue;
    if (/^H[1-6]$/.test(el.tagName)) blocks.push({ kind: "heading", text, level: Number(el.tagName[1]) });
    else blocks.push({ kind: "text", text: el.tagName === "LI" ? `• ${text}` : text });
  }
  while (blocks.at(-1)?.kind === "heading") blocks.pop(); // "References" with its list removed
  const words = blocks.reduce((n, b) => n + countWords(b.text), 0);
  // Pages written with plain <div>s and line breaks have no block tags to walk.
  if (words < countWords(root.textContent ?? "") * 0.3) {
    root.querySelectorAll("br,div,section").forEach((el) => el.before("\n"));
    return { title, blocks: textToBlocks(root.textContent ?? "") };
  }
  return { title, blocks };
}
