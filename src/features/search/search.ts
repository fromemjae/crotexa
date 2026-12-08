import { SEARCH } from "@/config/app";
import { db, type CortexaDB } from "@/data/local/db";
import { markdownToPlain } from "@/lib/markdown";

/**
 * On-device search over subjects, lessons, reviewers, cards and questions (plan §8.A): free,
 * private and works offline. Every word must match; accents and case don't matter.
 */
export type SearchKind = "subject" | "lesson" | "reviewer" | "flashcard" | "question";
export type SearchHit = { kind: SearchKind; id: string; title: string; snippet: string; subjectId: string; lessonId: string | null };

export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function matchSnippet(text: string, words: string[]): string | null {
  const hay = fold(text);
  if (!words.every((w) => hay.includes(w))) return null;
  const at = Math.min(...words.map((w) => hay.indexOf(w)));
  const start = Math.max(0, at - Math.floor(SEARCH.snippetChars / 3));
  const cut = text.slice(start, start + SEARCH.snippetChars).replace(/\s+/g, " ").trim();
  return `${start > 0 ? "…" : ""}${cut}${start + SEARCH.snippetChars < text.length ? "…" : ""}`;
}

export async function searchLibrary(query: string, database: CortexaDB = db): Promise<SearchHit[]> {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.join("").length < SEARCH.minChars) return [];
  const [subjects, lessons, reviewers, cards, questions] = await Promise.all([
    database.subjects.toArray(), database.lessons.toArray(), database.reviewers.toArray(), database.flashcards.toArray(), database.questions.toArray(),
  ]);
  const lessonOf = new Map(lessons.map((l) => [l.id, l]));
  const subjectTitle = new Map(subjects.map((s) => [s.id, s.title]));
  const hits: SearchHit[] = [];
  const collect = <T,>(rows: T[], toHit: (row: T) => SearchHit | null) => {
    let n = 0;
    for (const row of rows) {
      const hit = n < SEARCH.perGroup ? toHit(row) : null;
      if (hit) {
        hits.push(hit);
        n++;
      }
    }
  };
  const inLesson = (kind: SearchKind, row: { id: string; lesson_id: string }, title: string, text: string): SearchHit | null => {
    const lesson = lessonOf.get(row.lesson_id);
    const snippet = lesson ? matchSnippet(text, words) : null;
    return lesson && snippet !== null ? { kind, id: row.id, title: title || lesson.title, snippet, subjectId: lesson.subject_id, lessonId: lesson.id } : null;
  };
  collect(subjects, (s) => (matchSnippet(s.title, words) !== null ? { kind: "subject", id: s.id, title: s.title, snippet: "Subject", subjectId: s.id, lessonId: null } : null));
  collect(lessons, (l) => (matchSnippet(l.title, words) !== null ? { kind: "lesson", id: l.id, title: l.title, snippet: subjectTitle.get(l.subject_id) ?? "", subjectId: l.subject_id, lessonId: l.id } : null));
  collect(reviewers, (r) => inLesson("reviewer", r, "", `${markdownToPlain(r.summary_markdown)} ${r.key_terms_json.map((t) => `${t.term}: ${t.definition}`).join(" ")}`));
  collect(cards, (c) => inLesson("flashcard", c, c.front_text, `${c.front_text} ${c.back_text}`));
  collect(questions, (q) => inLesson("question", q, q.prompt, `${q.prompt} ${q.explanation ?? ""} ${q.correct_answer}`));
  return hits;
}
