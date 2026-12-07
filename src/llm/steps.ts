import { runCall1, runCall2, runOcr, runRegenerate, type PipelineDeps, type Usage } from "./pipeline.ts";
import type { RelayRequest } from "./relay/protocol.ts";

/**
 * Runs one pipeline step from a validated request. Shared by the relay (server keys) and by
 * BYOK mode on the phone (the student's own Gemini key), so both behave identically.
 */
export type StepResult =
  | { ok: true; payload: unknown; usage: Usage[]; attempts: number }
  | { ok: false; reason: "exhausted" | "failed"; retryAt: number; attempts: number; detail: string };

const failure = (r: { reason: "exhausted" | "failed"; retryAt: number; attempts: { provider: string; outcome: string }[] }): StepResult => ({
  ok: false,
  reason: r.reason,
  retryAt: r.retryAt,
  attempts: r.attempts.length,
  detail: r.attempts.map((a) => `${a.provider}:${a.outcome}`).join(","),
});

export async function runStep(body: RelayRequest, deps: PipelineDeps): Promise<StepResult> {
  switch (body.step) {
    case "call1": {
      const r = await runCall1(body.title, body.chunks, body.settings, deps);
      return r.ok ? { ok: true, payload: r.data, usage: [{ provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens }], attempts: r.attempts.length } : failure(r);
    }
    case "call2": {
      const r = await runCall2(body.title, body.chunks, body.subtopics, body.counts, body.settings, deps);
      return r.ok ? { ok: true, payload: { flashcards: r.flashcards, questions: r.questions, dropped: r.dropped }, usage: r.usage, attempts: r.attempts.length } : failure(r);
    }
    case "regenerate_item": {
      const r = await runRegenerate(body.item_type, body.chunk, body.current, body.reason, body.subtopic, body.settings, deps);
      return r.ok ? { ok: true, payload: { item: r.item }, usage: [r.usage], attempts: r.attempts.length } : failure(r);
    }
    case "ocr": {
      const r = await runOcr({ mimeType: body.image.mime_type, data: body.image.data }, deps);
      return r.ok ? { ok: true, payload: r.data, usage: [{ provider: r.provider, model: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens }], attempts: r.attempts.length } : failure(r);
    }
  }
}
