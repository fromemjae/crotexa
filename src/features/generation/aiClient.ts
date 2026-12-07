import { BYOK } from "@/config/ai";
import { RELAY } from "@/config/relay";
import { byokModel, getByokKey } from "@/features/byok/byokKey";
import { isOnline } from "@/lib/platform/network";
import { geminiProvider } from "@/llm/adapters";
import { RelayRequestSchema, type RelayRequest } from "@/llm/relay/protocol";
import { runStep } from "@/llm/steps";
import { MemoryUsageStore } from "@/llm/usage";
import { ProviderError } from "@/llm/types";

import { aiAvailability, callRelay, RelayCallError, type AiAvailability } from "./relayClient";

/**
 * One entry point for every AI action (plan §4, §5.4):
 *  - With the student's own key, the phone runs the same pipeline step directly against Gemini
 *    (no Cortexa limits). If that key is rate-limited, it falls back to the shared relay.
 *  - Otherwise the shared relay (Supabase Edge Function → Cloudflare Worker).
 */
export type AiSource = "byok" | "relay";
export type AiResult<T> = { result: T; provider: string | null; source: AiSource };

/** Per app session: cooldowns after the student's key hits its own free limits. */
const byokUsage = new MemoryUsageStore();

export async function aiMode(): Promise<{ availability: AiAvailability; source: AiSource | null }> {
  if (await getByokKey()) return { availability: isOnline() ? "ready" : "offline", source: "byok" };
  const availability = await aiAvailability();
  return { availability, source: availability === "ready" ? "relay" : null };
}

export async function runWithKey<T>(body: RelayRequest, key: string, fetchFn: typeof fetch = fetch): Promise<AiResult<T>> {
  const parsed = RelayRequestSchema.safeParse(body); // same caps as the relay
  if (!parsed.success) throw new RelayCallError("bad_request", parsed.error.issues[0]?.message ?? "invalid request");
  let authError: ProviderError | null = null;
  const base = geminiProvider(byokModel(), key, fetchFn);
  const provider = {
    ...base,
    call: async (...args: Parameters<typeof base.call>) => {
      try {
        return await base.call(...args);
      } catch (e) {
        if (e instanceof ProviderError && [400, 401, 403].includes(e.status) && /key|permission|auth/i.test(e.message)) authError = e;
        throw e;
      }
    },
  };
  const r = await runStep(parsed.data, {
    providers: [provider],
    router: { usage: byokUsage, timeoutMs: BYOK.requestTimeoutMs, cooldownMs: RELAY.cooldownBaseMs, maxCooldownMs: RELAY.cooldownMaxMs },
  });
  if (authError) throw new RelayCallError("byok_invalid", "Your Gemini key was refused. Check it in Settings.");
  if (r.ok) return { result: r.payload as T, provider: `byok:${provider.id}`, source: "byok" };
  if (r.reason === "exhausted") throw new RelayCallError("all_providers_busy", "Your own key has reached its free limit for now.", r.retryAt);
  throw new RelayCallError("generation_failed", "The AI couldn't produce a valid result.", r.retryAt);
}

export async function callAi<T>(body: RelayRequest, fetchFn: typeof fetch = fetch): Promise<AiResult<T>> {
  const key = await getByokKey();
  if (key) {
    if (!isOnline()) throw new RelayCallError("offline", "offline");
    try {
      return await runWithKey<T>(body, key, fetchFn);
    } catch (e) {
      // The student's own quota ran out: the shared relay may still have room.
      if (e instanceof RelayCallError && e.code === "all_providers_busy" && (await aiAvailability()) === "ready") {
        return { ...(await callRelay<T>(body, fetchFn)), source: "relay" };
      }
      throw e;
    }
  }
  return { ...(await callRelay<T>(body, fetchFn)), source: "relay" };
}
