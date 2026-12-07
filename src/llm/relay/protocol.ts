import { z } from "zod";

import { RELAY } from "../../config/relay.ts";

/** Wire contract between the app (src/features/generation/relayClient.ts) and both relays. */

const Chunk = z.object({
  id: z.string().regex(/^c\d{1,3}$/),
  heading: z.string().max(400).nullable(),
  text: z.string().min(1).max(RELAY.maxChunkChars),
});

const Settings = z.object({ language: z.enum(["en", "fil", "match"]), difficulty: z.enum(["easy", "medium", "hard"]) });

const totalChars = (chunks: { text: string }[]) => chunks.reduce((n, c) => n + c.text.length, 0) <= RELAY.maxTotalChars;

export const RelayRequestSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("call1"),
    lesson_id: z.uuid(),
    title: z.string().min(1).max(200),
    chunks: z.array(Chunk).min(1).max(RELAY.maxChunks).refine(totalChars, "source too long"),
    settings: Settings,
  }),
  z.object({
    step: z.literal("call2"),
    lesson_id: z.uuid(),
    title: z.string().min(1).max(200),
    chunks: z.array(Chunk).min(1).max(RELAY.maxChunks).refine(totalChars, "source too long"),
    settings: Settings,
    subtopics: z.array(z.string().min(1).max(80)).min(1).max(12),
    counts: z.object({
      flashcards: z.number().int().min(0).max(40),
      mcq: z.number().int().min(0).max(30),
      tf: z.number().int().min(0).max(30),
      identification: z.number().int().min(0).max(30),
    }),
  }),
  z.object({
    step: z.literal("regenerate_item"),
    lesson_id: z.uuid(),
    item_type: z.enum(["flashcard", "question"]),
    chunk: Chunk,
    current: z.string().min(1).max(3000),
    reason: z.string().max(500).nullable(),
    subtopic: z.string().max(80).nullable(),
    settings: Settings,
  }),
  z.object({
    step: z.literal("ocr"),
    image: z.object({
      mime_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
      data: z.string().min(100).max(RELAY.maxImageBase64Chars).regex(/^[A-Za-z0-9+/]+=*$/, "base64"),
    }),
  }),
]);
export type RelayRequest = z.infer<typeof RelayRequestSchema>;

/** Error codes the app turns into plain-language states (plan §4 Fallback Matrix). */
export type RelayErrorCode = "bad_request" | "unauthorized" | "forbidden_origin" | "user_quota" | "rate_limited" | "all_providers_busy" | "generation_failed" | "server_error";

export type RelayError = { error: RelayErrorCode; message: string; run_after?: string };
