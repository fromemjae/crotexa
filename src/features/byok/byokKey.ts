import { BYOK } from "@/config/ai";
import { db, getMeta, setMeta, type CortexaDB } from "@/data/local/db";
import { createStore } from "@/lib/store";
import { PROVIDERS } from "@/llm/providers.config";

/**
 * The student's own free Gemini key (plan §5.4, §13). Stored only in this device's IndexedDB
 * (the local `meta` table, which never syncs), sent only to Google, never to Cortexa's servers,
 * never logged, and removed on sign-out.
 */
const KEY = "byok.gemini";

export const byokState = createStore<{ hasKey: boolean | null }>({ hasKey: null });

export async function getByokKey(database: CortexaDB = db): Promise<string | null> {
  const k = await getMeta<string | null>(KEY, null, database);
  byokState.set({ hasKey: Boolean(k) });
  return k;
}

export async function saveByokKey(key: string, database: CortexaDB = db): Promise<void> {
  await setMeta(KEY, key.trim(), database);
  byokState.set({ hasKey: true });
}

export async function removeByokKey(database: CortexaDB = db): Promise<void> {
  await database.meta.delete(KEY);
  byokState.set({ hasKey: false });
}

export const looksLikeKey = (k: string) => BYOK.keyPattern.test(k.trim());

/** Masked for display: "AIza…x9Qk". */
export const maskKey = (k: string) => (k.length > 10 ? `${k.slice(0, 4)}…${k.slice(-4)}` : "••••");

export const byokModel = () => PROVIDERS.find((p) => p.id === BYOK.providerId)!;

export type KeyTest = "ok" | "invalid" | "quota" | "offline" | "error";

/** "Test key": a free metadata request (no tokens used) for the configured model. */
export async function testByokKey(key: string, fetchFn: typeof fetch = fetch): Promise<KeyTest> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), BYOK.testTimeoutMs);
  try {
    const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(byokModel().model)}`, {
      headers: { "x-goog-api-key": key.trim() },
      signal: ctrl.signal,
    });
    if (res.ok) return "ok";
    if (res.status === 429) return "quota";
    if (res.status === 400 || res.status === 401 || res.status === 403) return "invalid";
    return "error";
  } catch {
    return typeof navigator !== "undefined" && navigator.onLine === false ? "offline" : "error";
  } finally {
    clearTimeout(timer);
  }
}
