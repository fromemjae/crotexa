import type { UsageState, UsageStore } from "../usage.ts";

/**
 * Tiny PostgREST / GoTrue client for the relay (service role). Plain fetch keeps the relay
 * bundle small and identical on Deno and Workers.
 */
export type Admin = {
  getUserId(accessToken: string): Promise<string | null>;
  rpc<T>(fn: string, args: Record<string, unknown>): Promise<T>;
  insert(table: string, row: Record<string, unknown>): Promise<void>;
  select<T>(table: string, query: string): Promise<T[]>;
};

export function supabaseAdmin(url: string, serviceKey: string, fetchFn: typeof fetch = fetch): Admin {
  const base = url.replace(/\/$/, "");
  const headers = { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, "content-type": "application/json" };
  const check = async (res: Response, what: string) => {
    if (!res.ok) throw new Error(`${what}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };
  return {
    async getUserId(accessToken) {
      const res = await fetchFn(`${base}/auth/v1/user`, { headers: { apikey: serviceKey, authorization: `Bearer ${accessToken}` } });
      if (res.status === 401 || res.status === 403) return null;
      await check(res, "auth");
      const user = (await res.json()) as { id?: string };
      return user.id ?? null;
    },
    async rpc<T>(fn: string, args: Record<string, unknown>) {
      const res = await check(await fetchFn(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) }), fn);
      const text = await res.text(); // functions that return void answer 204 with no body
      return (text ? JSON.parse(text) : null) as T;
    },
    async insert(table, row) {
      await check(
        await fetchFn(`${base}/rest/v1/${table}`, { method: "POST", headers: { ...headers, prefer: "return=minimal" }, body: JSON.stringify(row) }),
        `insert ${table}`,
      );
    },
    async select<T>(table: string, query: string) {
      const res = await check(await fetchFn(`${base}/rest/v1/${table}?${query}`, { headers }), `select ${table}`);
      return (await res.json()) as T[];
    },
  };
}

/** provider_usage-backed store, shared by both relays so they see one budget (plan §5.2). */
export class SupabaseUsageStore implements UsageStore {
  constructor(private admin: Admin) {}
  async get(provider: string, day: string): Promise<UsageState> {
    const rows = await this.admin.select<{ requests: number; input_tokens: number; output_tokens: number; cooldown_until: string | null; cooldown_level: number }>(
      "provider_usage",
      `select=requests,input_tokens,output_tokens,cooldown_until,cooldown_level&provider=eq.${encodeURIComponent(provider)}&usage_date=eq.${day}`,
    );
    const r = rows[0];
    return {
      requests: r?.requests ?? 0,
      tokens: Number(r?.input_tokens ?? 0) + Number(r?.output_tokens ?? 0),
      cooldownUntil: r?.cooldown_until ? Date.parse(r.cooldown_until) : null,
      cooldownLevel: r?.cooldown_level ?? 0,
    };
  }
  async record(provider: string, day: string, d: { requests: number; inputTokens: number; outputTokens: number }) {
    await this.admin.rpc("record_provider_usage", { p_provider: provider, p_day: day, p_requests: d.requests, p_input: d.inputTokens, p_output: d.outputTokens });
  }
  async setCooldown(provider: string, until: number | null, level: number) {
    await this.admin.rpc("set_provider_cooldown", { p_provider: provider, p_until: until ? new Date(until).toISOString() : null, p_level: level });
  }
}

/** Falls back to per-isolate memory if the usage tables are unreachable (degraded, not down). */
export class ResilientUsageStore implements UsageStore {
  constructor(
    private primary: UsageStore,
    private fallback: UsageStore,
    private onError: (e: unknown) => void = () => undefined,
  ) {}
  private async run<T>(fn: (s: UsageStore) => Promise<T>): Promise<T> {
    try {
      return await fn(this.primary);
    } catch (e) {
      this.onError(e);
      return fn(this.fallback);
    }
  }
  get(provider: string, day: string) {
    return this.run((s) => s.get(provider, day));
  }
  record(provider: string, day: string, d: { requests: number; inputTokens: number; outputTokens: number }) {
    return this.run((s) => s.record(provider, day, d));
  }
  setCooldown(provider: string, until: number | null, level: number) {
    return this.run((s) => s.setCooldown(provider, until, level));
  }
}
