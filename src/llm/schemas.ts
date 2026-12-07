import { z } from "zod";

/**
 * AI output contracts (plan §6). Top-level shapes are strict; items are validated one by one
 * so a single malformed card costs one card, not the whole response.
 */

const text = (max: number) => z.string().trim().min(1).max(max);

export const Call1Schema = z.object({
  reviewer_markdown: text(60_000),
  key_terms: z.array(z.object({ term: text(120), definition: text(600) })).max(40).default([]),
  concept_map: z.array(z.object({ concept: text(120), related: z.array(text(120)).max(8).default([]) })).max(30).default([]),
  subtopics: z.array(text(80)).min(1).max(12),
});
export type Call1Output = z.infer<typeof Call1Schema>;

export const CALL1_SHAPE =
  '{"reviewer_markdown": string, "key_terms": [{"term": string, "definition": string}], "concept_map": [{"concept": string, "related": [string]}], "subtopics": [string]}';

export const FlashcardSchema = z.object({
  front: text(400),
  back: text(1200),
  chunk_id: z.string().regex(/^c\d{1,3}$/),
  source_quote: text(600),
});
export type FlashcardItem = z.infer<typeof FlashcardSchema>;

export const QuestionSchema = z
  .object({
    type: z.enum(["mcq", "tf", "identification"]),
    prompt: text(800),
    options: z.array(text(300)).max(6).default([]),
    answer: text(300),
    explanation: text(1200),
    subtopic: text(80),
    chunk_id: z.string().regex(/^c\d{1,3}$/),
    source_quote: text(600),
  })
  .transform((q, ctx) => {
    const eq = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
    if (q.type === "tf") {
      const a = q.answer.trim().toLowerCase();
      if (!["true", "false", "tama", "mali"].includes(a)) ctx.addIssue({ code: "custom", message: "tf answer must be True or False" });
      const isTrue = a === "true" || a === "tama";
      return { ...q, options: ["True", "False"], answer: isTrue ? "True" : "False" };
    }
    if (q.type === "mcq") {
      const options = [...new Map(q.options.map((o) => [o.toLowerCase(), o])).values()];
      const match = options.find((o) => eq(o, q.answer));
      if (options.length < 3 || !match) ctx.addIssue({ code: "custom", message: "mcq needs 3-6 distinct options including the answer" });
      return { ...q, options, answer: match ?? q.answer };
    }
    return { ...q, options: [] };
  });
export type QuestionItem = z.infer<typeof QuestionSchema>;

export const Call2Schema = z.object({
  flashcards: z.array(z.unknown()).max(80).default([]),
  questions: z.array(z.unknown()).max(60).default([]),
});

export const CALL2_SHAPE =
  '{"flashcards": [{"front": string, "back": string, "chunk_id": "c1", "source_quote": string}], "questions": [{"type": "mcq"|"tf"|"identification", "prompt": string, "options": [string], "answer": string, "explanation": string, "subtopic": string, "chunk_id": "c1", "source_quote": string}]}';

export const RegenFlashcardOutput = z.object({ flashcard: z.unknown() });
export const RegenQuestionOutput = z.object({ question: z.unknown() });

/** Vision OCR of one scanned page or photo (plan §6: Gemini vision, Tesseract as fallback). */
export const OcrSchema = z.object({
  text: z.string().max(40_000),
  legible: z.boolean().default(true),
});
export type OcrOutput = z.infer<typeof OcrSchema>;
export const OCR_SHAPE = '{"text": string, "legible": boolean}';
