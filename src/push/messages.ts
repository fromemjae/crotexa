/** Push texts. The service worker shows them as they arrive, so the wording lives in one place. */
export type PushKind = "reminder" | "ai_ready";
export type PushMessage = { title: string; body: string; url: string; tag: string };

export function pushMessage(p: { kind: PushKind; count: number; lesson_id?: string | null }): PushMessage {
  if (p.kind === "ai_ready")
    return {
      title: "Free AI is available again",
      body: p.count === 1 ? "Open Cortexa to finish your reviewer." : `Open Cortexa to finish your ${p.count} reviewers.`,
      url: p.lesson_id ? `/lesson/${p.lesson_id}` : "/",
      tag: "ai_ready",
    };
  return {
    title: p.count === 1 ? "1 card to review today" : `${p.count} cards to review today`,
    body: "A short session now keeps them fresh.",
    url: "/review",
    tag: "reminder",
  };
}
