import { quoteIsInChunk } from "./citations.ts";
import { questionCounts } from "./counts.ts";
import { call1Request, call2Request, ocrRequest, regenerateRequest, type Call2Counts, type PromptChunk, type PromptSettings } from "./prompts.ts";
import { generate, type Parse, type RouterOptions, type RouterResult } from "./router.ts";
import {
  CALL1_SHAPE,
  CALL2_SHAPE,
  Call1Schema,
  Call2Schema,
  FlashcardSchema,
  OCR_SHAPE,
  OcrSchema,
  QuestionSchema,
  type FlashcardItem,
  type QuestionItem,
  RegenFlashcardOutput,
  RegenQuestionOutput,
} from "./schemas.ts";
import type { AttemptLog, Provider } from "./types.ts";

export { questionCounts };

/**
 * The 2-call pipeline (plan §6): Call 1 → reviewer, Call 2 → cards + questions. Every card and
 * question is schema-checked item by item and citation-checked against its chunk; when too
 * many fail the check, Call 2 runs once more for the shortfall (plan §4: "regenerates once").
 */

export type PipelineDeps = { providers: Provider[]; router: RouterOptions };
export type Usage = { provider: string; model: string; inputTokens: number; outputTokens: number };

const zodParse =
  <T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { message: string } } }): Parse<T> =>
  (json) => {
    if (json === undefined) return { ok: false, error: "no JSON object found" };
    const r = schema.safeParse(json);
    return r.success ? { ok: true, data: r.data } : { ok: false, error: r.error.message };
  };

/** Vision OCR of one page (Gemini only: the router skips providers that can't see images). */
export async function runOcr(image: { mimeType: string; data: string }, deps: PipelineDeps) {
  return generate("ocr", ocrRequest(image), zodParse(OcrSchema), OCR_SHAPE, deps.providers, deps.router);
}

export async function runCall1(title: string, chunks: PromptChunk[], s: PromptSettings, deps: PipelineDeps) {
  return generate("call1", call1Request(title, chunks, s), zodParse(Call1Schema), CALL1_SHAPE, deps.providers, deps.router);
}

type ItemsParse = { flashcards: FlashcardItem[]; questions: QuestionItem[]; invalid: number };

function parseItems(chunkIds: Set<string>): Parse<ItemsParse> {
  return (json) => {
    const top = Call2Schema.safeParse(json);
    if (!top.success) return { ok: false, error: json === undefined ? "no JSON object found" : top.error.message };
    let invalid = 0;
    const flashcards: FlashcardItem[] = [];
    const questions: QuestionItem[] = [];
    for (const raw of top.data.flashcards) {
      const r = FlashcardSchema.safeParse(raw);
      if (r.success && chunkIds.has(r.data.chunk_id)) flashcards.push(r.data);
      else invalid++;
    }
    for (const raw of top.data.questions) {
      const r = QuestionSchema.safeParse(raw);
      if (r.success && chunkIds.has(r.data.chunk_id)) questions.push(r.data);
      else invalid++;
    }
    if (flashcards.length + questions.length === 0) return { ok: false, error: "no valid flashcards or questions (check fields, chunk_id and option rules)" };
    return { ok: true, data: { flashcards, questions, invalid } };
  };
}

export type Call2Result =
  | { ok: true; flashcards: FlashcardItem[]; questions: QuestionItem[]; dropped: { invalid: number; uncited: number }; usage: Usage[]; attempts: AttemptLog[] }
  | (Extract<RouterResult<unknown>, { ok: false }> & { usage: Usage[] });

const key = (s: string) => s.toLowerCase().replace(/\W+/g, " ").trim();

export async function runCall2(
  title: string,
  chunks: PromptChunk[],
  subtopics: string[],
  counts: Call2Counts,
  s: PromptSettings,
  deps: PipelineDeps,
): Promise<Call2Result> {
  const byId = new Map(chunks.map((c) => [c.id, c.text]));
  const parse = parseItems(new Set(byId.keys()));
  const usage: Usage[] = [];
  const attempts: AttemptLog[] = [];
  const flashcards: FlashcardItem[] = [];
  const questions: QuestionItem[] = [];
  const seen = new Set<string>();
  const dropped = { invalid: 0, uncited: 0 };
  const canonical = new Map(subtopics.map((t) => [t.toLowerCase(), t]));

  const absorb = (d: ItemsParse) => {
    dropped.invalid += d.invalid;
    for (const f of d.flashcards) {
      if (!quoteIsInChunk(f.source_quote, byId.get(f.chunk_id) ?? "")) dropped.uncited++;
      else if (!seen.has(`f:${key(f.front)}`) && flashcards.length < counts.flashcards) {
        seen.add(`f:${key(f.front)}`);
        flashcards.push(f);
      }
    }
    const qTotal = counts.mcq + counts.tf + counts.identification;
    for (const q of d.questions) {
      if (!quoteIsInChunk(q.source_quote, byId.get(q.chunk_id) ?? "")) dropped.uncited++;
      else if (!seen.has(`q:${key(q.prompt)}`) && questions.length < qTotal) {
        seen.add(`q:${key(q.prompt)}`);
        questions.push({ ...q, subtopic: canonical.get(q.subtopic.toLowerCase()) ?? q.subtopic });
      }
    }
  };

  const first = await generate("call2", call2Request(title, chunks, subtopics, counts, s), parse, CALL2_SHAPE, deps.providers, deps.router);
  attempts.push(...first.attempts);
  if (!first.ok) return { ...first, attempts, usage };
  usage.push({ provider: first.provider, model: first.model, inputTokens: first.inputTokens, outputTokens: first.outputTokens });
  absorb(first.data);

  // One top-up when the citation check removed too much (fewer, trustworthy items otherwise).
  const qTotal = counts.mcq + counts.tf + counts.identification;
  const short = flashcards.length < counts.flashcards * 0.6 || questions.length < qTotal * 0.6;
  if (short && dropped.uncited > 0) {
    const missing: Call2Counts = {
      flashcards: Math.max(0, counts.flashcards - flashcards.length),
      ...questionCounts(Math.max(0, qTotal - questions.length), { mcq: counts.mcq, tf: counts.tf, identification: counts.identification }),
    };
    const avoid = [...flashcards.map((f) => f.front), ...questions.map((q) => q.prompt)].slice(0, 60);
    const again = await generate("call2", call2Request(title, chunks, subtopics, missing, s, avoid), parse, CALL2_SHAPE, deps.providers, deps.router);
    attempts.push(...again.attempts);
    if (again.ok) {
      usage.push({ provider: again.provider, model: again.model, inputTokens: again.inputTokens, outputTokens: again.outputTokens });
      absorb(again.data);
    }
  }
  return { ok: true, flashcards, questions, dropped, usage, attempts };
}

export type RegenerateResult =
  | { ok: true; item: FlashcardItem | QuestionItem; usage: Usage; attempts: AttemptLog[] }
  | (Extract<RouterResult<unknown>, { ok: false }> & { uncited?: boolean });

export async function runRegenerate(
  itemType: "flashcard" | "question",
  chunk: PromptChunk,
  current: string,
  reason: string | null,
  subtopic: string | null,
  s: PromptSettings,
  deps: PipelineDeps,
): Promise<RegenerateResult> {
  const parse: Parse<FlashcardItem | QuestionItem> = (json) => {
    const outer = (itemType === "flashcard" ? RegenFlashcardOutput : RegenQuestionOutput).safeParse(json);
    if (!outer.success) return { ok: false, error: json === undefined ? "no JSON object found" : outer.error.message };
    const inner = (itemType === "flashcard" ? FlashcardSchema : QuestionSchema).safeParse(
      "flashcard" in outer.data ? outer.data.flashcard : (outer.data as { question: unknown }).question,
    );
    if (!inner.success) return { ok: false, error: inner.error.message };
    if (!quoteIsInChunk(inner.data.source_quote, chunk.text)) return { ok: false, error: "source_quote is not copied exactly from the chunk" };
    return { ok: true, data: { ...inner.data, chunk_id: chunk.id } };
  };
  const shape = itemType === "flashcard" ? '{"flashcard": {...}}' : '{"question": {...}}';
  const r = await generate("regenerate_item", regenerateRequest(itemType, chunk, current, reason, subtopic, s), parse, shape, deps.providers, deps.router);
  if (!r.ok) return r;
  return { ok: true, item: r.data, usage: { provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens }, attempts: r.attempts };
}
