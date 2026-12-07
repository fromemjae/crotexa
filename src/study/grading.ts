import type { Question } from "@/data/types";

/**
 * Answer checking. Multiple choice and true/false must match the stored option; an
 * identification answer is forgiving about case, accents, punctuation, articles and one
 * small typo (two for longer answers), because students type on phones.
 */
export function normalizeAnswer(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(the|a|an|ang|mga|ng)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

export function isCorrect(q: Pick<Question, "question_type" | "correct_answer">, answer: string | null | undefined): boolean {
  if (!answer) return false;
  if (q.question_type !== "identification") return answer.trim().toLowerCase() === q.correct_answer.trim().toLowerCase();
  const a = normalizeAnswer(answer);
  const b = normalizeAnswer(q.correct_answer);
  if (!a || !b) return false;
  if (a === b) return true;
  const tolerance = b.length >= 12 ? 2 : b.length >= 5 ? 1 : 0;
  return editDistance(a, b) <= tolerance;
}
