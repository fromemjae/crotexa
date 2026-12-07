import { AI_CLIENT } from "@/config/ai";
import { isBackendConfigured } from "@/config/env";
import { supabase } from "@/data/remote/supabase";
import type { RelayError, RelayErrorCode, RelayRequest } from "@/llm/relay/protocol";
import { isOnline } from "@/lib/platform/network";

/**
 * Calls the AI relay with automatic failover (plan §4: "Supabase Edge Function down → client
 * switches to the Cloudflare Worker relay URL"). Fails over on network errors, timeouts and
 * non-relay responses (404, gateway errors); a relay's own answer (quota, busy) is final.
 */
export type RelayFailure = RelayErrorCode | "not_configured" | "signed_out" | "offline" | "network" | "byok_invalid";

export class RelayCallError extends Error {
  constructor(
    public readonly code: RelayFailure,
    message: string,
    public readonly runAfter: number | null = null,
  ) {
    super(message);
    this.name = "RelayCallError";
  }
}

export type AiAvailability = "ready" | "not_configured" | "signed_out" | "offline";

export async function aiAvailability(): Promise<AiAvailability> {
  if (!isBackendConfigured || !supabase || AI_CLIENT.relayUrls.length === 0) return "not_configured";
  const { data } = await supabase.auth.getSession();
  if (!data.session) return "signed_out";
  return isOnline() ? "ready" : "offline";
}

const isRelayError = (b: unknown): b is RelayError => typeof b === "object" && b !== null && typeof (b as RelayError).error === "string";

export async function callRelay<T>(body: RelayRequest, fetchFn: typeof fetch = fetch): Promise<{ result: T; provider: string | null }> {
  const availability = await aiAvailability();
  if (availability !== "ready") throw new RelayCallError(availability, availability);
  const { data } = await supabase!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new RelayCallError("signed_out", "signed_out");

  let lastError: unknown = null;
  for (const url of AI_CLIENT.relayUrls) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), AI_CLIENT.requestTimeoutMs);
    try {
      const res = await fetchFn(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const payload: unknown = await res.json().catch(() => null);
      if (res.ok && payload && (payload as { ok?: boolean }).ok) {
        const p = payload as { result: T; provider: string | null };
        return { result: p.result, provider: p.provider };
      }
      if (isRelayError(payload) && payload.error !== "server_error") {
        throw new RelayCallError(payload.error, payload.message, payload.run_after ? Date.parse(payload.run_after) : null);
      }
      lastError = new Error(`relay ${res.status}`); // not our relay's answer: try the backup
    } catch (e) {
      if (e instanceof RelayCallError) throw e;
      lastError = e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new RelayCallError(isOnline() ? "network" : "offline", lastError instanceof Error ? lastError.message : "relay unreachable");
}

/** Plain-language text for an AI action that failed (plan §4 Fallback Matrix wording). */
export function relayErrorMessage(e: unknown): string {
  if (!(e instanceof RelayCallError)) return e instanceof Error ? e.message : "Something went wrong. Try again.";
  switch (e.code) {
    case "not_configured":
      return "AI isn't set up on this copy of Cortexa yet.";
    case "signed_out":
    case "unauthorized":
      return "Sign in to use AI.";
    case "offline":
      return "You're offline. Try again when you're connected.";
    case "network":
      return "Couldn't reach the AI service. Try again in a moment.";
    case "all_providers_busy":
      return "Free AI is busy right now. Try again later, or edit the item yourself.";
    case "rate_limited":
      return "Too many AI requests in a row. Wait a minute and try again.";
    case "byok_invalid":
      return "Your Gemini key was refused. Check or remove it in Settings.";
    case "user_quota":
      return `${e.message} It resets at 8:00 AM.`;
    default:
      return e.message || "The AI couldn't do that. Try again.";
  }
}
