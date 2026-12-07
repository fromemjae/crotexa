import { NOAI } from "../config/noai";

/**
 * No-AI mode (plan §7): a reviewer from the document's headings, cloze-style flashcards from
 * definition sentences ("X is…", "X refers to…", "X — …", "Ang X ay…") and fill-in-the-blank
 * questions whose distractors are the lesson's other defined terms. Pure and deterministic:
 * runs on the phone with no network. Output matches the AI pipeline's shapes, so the same save
 * path stores it and "Upgrade with AI" later replaces it.
 */

export type BasicChunk = { id: string; heading: string | null; text: string };
export type Definition = { term: string; article: string | null; verb: string; definition: string; sentence: string; chunkId: string; heading: string | null };
export type BasicCard = { front: string; back: string; chunk_id: string; source_quote: string };
export type BasicQuestion = {
  type: "mcq" | "identification";
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
  subtopic: string;
  chunk_id: string;
  source_quote: string;
};
export type BasicLesson = {
  reviewer_markdown: string;
  key_terms: { term: string; definition: string }[];
  subtopics: string[];
  flashcards: BasicCard[];
  questions: BasicQuestion[];
};

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Sentences of a paragraph, keeping their exact source text (needed for View in source). */
export function sentences(paragraph: string): string[] {
  const out: string[] = [];
  const re = /[^.!?]+(?:[.!?]+["'”’)\]]*|$)/g;
  let buf = "";
  for (const m of paragraph.match(re) ?? []) {
    buf += m;
    const t = buf.trim();
    // Don't split after common abbreviations or initials ("e.g.", "Dr.", "J.").
    if (/(?:\b(?:e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|No|Fig|[A-Z])|(?:^|[\s(])[a-z])\.$/.test(t)) continue;
    if (t) out.push(t);
    buf = "";
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

/** Paragraphs, with short unpunctuated lines (inline sub-headings from merged chunks) split off. */
function blocks(text: string): { kind: "heading" | "para"; text: string }[] {
  const out: { kind: "heading" | "para"; text: string }[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const lines = para.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1 && words(lines[0]!) <= 10 && !/[.!?:;,]$/.test(lines[0]!)) {
      out.push({ kind: "heading", text: lines.shift()! });
    }
    if (lines.length) out.push({ kind: "para", text: lines.join(" ") });
  }
  return out;
}

const PRONOUNS = /^(?:it|this|that|these|those|they|there|here|he|she|we|you|i|one|each|some|many|most|all|both|such|which|what|who|its|their|our|his|her)$/i;
const ARTICLE = /^(?:the|a|an|ang|mga)\s+/i;

const PATTERNS: { re: RegExp; verb: string }[] = [
  { re: /^(?:ang\s+)?(.{2,80}?)\s+ay\s+(.{8,})$/i, verb: "ay" },
  { re: /^(.{2,80}?)\s+(?:—|–|-{1,2}|:)\s+(.{8,})$/, verb: "—" },
  { re: /^(.{2,80}?)\s+(refers? to|is defined as|are defined as|is known as|means|is called|are called)\s+(.{8,})$/i, verb: "" },
  { re: /^(.{2,80}?)\s+(is|are)\s+(an?|the|one|any|those|that|a type|a kind|a form|a process|a set)\b(.{4,})$/i, verb: "" },
];

/** Finds "X is …" style definitions in one sentence. */
export function parseDefinition(sentence: string): { term: string; article: string | null; verb: string; definition: string } | null {
  const s = sentence.replace(/\s+/g, " ").trim();
  const n = words(s);
  if (n < NOAI.minSentenceWords || n > NOAI.maxSentenceWords) return null;
  for (const { re, verb } of PATTERNS) {
    const m = re.exec(s);
    if (!m) continue;
    const article = verb === "ay" ? null : (ARTICLE.exec(m[1]!.trim())?.[0].trim().toLowerCase() ?? null);
    const term = m[1]!.trim().replace(ARTICLE, "").replace(/[“"'‘’”]/g, "").trim();
    const v = verb || m[2]!.toLowerCase();
    const rest = verb ? m[2]! : m.slice(3).join("");
    if (!term || words(term) > NOAI.maxTermWords) continue;
    if (PRONOUNS.test(term.split(" ")[0]!)) continue;
    if (/[,;()]/.test(term) || /^\d/.test(term)) continue;
    // "is" patterns need a noun-ish subject: starts with a capital or the sentence started with an article.
    if (v === "is" || v === "are") {
      const startsCapital = /^[A-ZÀ-Ý]/.test(m[1]!.trim());
      if (!startsCapital) continue;
    }
    // Key-term definitions read best without "is"/"are": "Osmosis: the movement of water…".
    const body = verb === "—" || verb === "ay" ? rest : v === "is" || v === "are" ? rest : `${v} ${rest}`;
    const definition = capitalize(body.trim().replace(/\s+/g, " "));
    return { term, article, verb: v, definition };
  }
  return null;
}

export function findDefinitions(chunks: BasicChunk[]): Definition[] {
  const seen = new Set<string>();
  const out: Definition[] = [];
  for (const c of chunks) {
    let heading = c.heading;
    for (const b of blocks(c.text)) {
      if (b.kind === "heading") {
        heading = b.text;
        continue;
      }
      for (const sentence of sentences(b.text)) {
        const d = parseDefinition(sentence);
        if (!d) continue;
        const key = d.term.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...d, sentence, chunkId: c.id, heading });
      }
    }
  }
  return out;
}

/** Escapes Markdown control characters so source text can't inject formatting. */
export const escapeMd = (s: string) => s.replace(/([\\`*_[\]#<>|~])/g, "\\$1");

function cardFront(d: Definition): string {
  if (d.verb === "ay") return `Ano ang ${d.term}?`;
  const plural = d.verb === "are" || d.verb === "are called" || d.verb === "are defined as";
  return `What ${plural ? "are" : "is"} ${d.article === "the" ? "the " : ""}${d.term}?`;
}

/** The definition sentence with its term in bold (escaped, so source text can't inject Markdown). */
function boldTerm(sentence: string, term: string): string {
  const i = sentence.toLowerCase().indexOf(term.toLowerCase());
  if (i === -1) return escapeMd(sentence);
  return `${escapeMd(sentence.slice(0, i))}**${escapeMd(sentence.slice(i, i + term.length))}**${escapeMd(sentence.slice(i + term.length))}`;
}

/** Replaces the term (first occurrence, case-insensitive) with a blank. */
export function blankOut(sentence: string, term: string): string | null {
  const i = sentence.toLowerCase().indexOf(term.toLowerCase());
  if (i === -1) return null;
  return `${sentence.slice(0, i)}_____${sentence.slice(i + term.length)}`;
}

/** Deterministic pick of `n` distractors, spread through the list from a seed. */
function distractors(all: string[], answer: string, n: number, seed: number): string[] {
  const pool = all.filter((t) => t.toLowerCase() !== answer.toLowerCase());
  const out: string[] = [];
  for (let i = 0; out.length < n && i < pool.length; i++) out.push(pool[(seed * 7 + i) % pool.length]!);
  return out;
}

export function buildBasicLesson(title: string, chunks: BasicChunk[]): BasicLesson {
  const defs = findDefinitions(chunks);
  const terms = defs.map((d) => d.term);

  // --- Reviewer: one section per heading; definitions first, then paragraph lead sentences.
  type Section = { heading: string; points: string[] };
  const sections: Section[] = [];
  const section = (h: string | null) => {
    const name = h?.trim() || title;
    let s = sections.find((x) => x.heading === name);
    if (!s) sections.push((s = { heading: name, points: [] }));
    return s;
  };
  const defBySentence = new Map(defs.map((d) => [d.sentence, d]));
  for (const c of chunks) {
    let current = section(c.heading);
    for (const b of blocks(c.text)) {
      if (b.kind === "heading") {
        current = section(b.text);
        continue;
      }
      const ss = sentences(b.text);
      const defsHere = ss.map((s) => defBySentence.get(s)).filter((d): d is Definition => Boolean(d));
      for (const d of defsHere) {
        if (current.points.length < NOAI.keyPointsPerSection) current.points.push(boldTerm(d.sentence, d.term));
      }
      const lead = ss[0];
      if (lead && !defBySentence.has(lead) && words(lead) >= NOAI.minSentenceWords && current.points.length < NOAI.keyPointsPerSection) {
        current.points.push(escapeMd(lead));
      }
    }
  }
  const md = sections
    .filter((s) => s.points.length)
    .map((s) => [`## ${escapeMd(s.heading)}`, "", ...s.points.map((p) => `- ${p}`)].join("\n"))
    .join("\n\n");
  const reviewer_markdown = [
    md || `## ${escapeMd(title)}\n\nNo headings or definitions were found. Read the source text, or add cards yourself.`,
    "",
    "_Basic reviewer, made on your phone without AI._",
  ].join("\n");

  // --- Flashcards: one per defined term.
  const flashcards: BasicCard[] = defs.slice(0, NOAI.maxCards).map((d) => ({
    front: cardFront(d),
    back: d.sentence,
    chunk_id: d.chunkId,
    source_quote: d.sentence,
  }));

  // --- Questions: blank the term; multiple choice from other terms when there are enough.
  const questions: BasicQuestion[] = [];
  defs.forEach((d, i) => {
    if (questions.length >= NOAI.maxQuestions) return;
    const prompt = blankOut(d.sentence, d.term);
    if (!prompt) return;
    const subtopic = (d.heading?.trim() || "General").slice(0, 80);
    const base = { prompt: `Fill in the blank: ${prompt}`, answer: d.term, explanation: `"${d.sentence}"`, subtopic, chunk_id: d.chunkId, source_quote: d.sentence };
    const opts = terms.length >= NOAI.mcqOptions ? distractors(terms, d.term, NOAI.mcqOptions - 1, i) : [];
    const typed = opts.length < NOAI.mcqOptions - 1 || (i + 1) % NOAI.identificationEvery === 0;
    questions.push(typed ? { ...base, type: "identification", options: [] } : { ...base, type: "mcq", options: [d.term, ...opts].map(capitalize), answer: capitalize(d.term) });
  });

  const subtopics = [...new Set(questions.map((q) => q.subtopic))].slice(0, 12);
  return {
    reviewer_markdown,
    key_terms: defs.slice(0, 40).map((d) => ({ term: d.term.slice(0, 120), definition: d.definition.slice(0, 600) })),
    subtopics: subtopics.length ? subtopics : ["General"],
    flashcards,
    questions,
  };
}
