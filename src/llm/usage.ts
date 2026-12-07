/** Per-provider, per-UTC-day usage and cooldown state (plan §5.2, provider_usage table). */
export type UsageState = { requests: number; tokens: number; cooldownUntil: number | null; cooldownLevel: number };

export interface UsageStore {
  get(provider: string, day: string): Promise<UsageState>;
  record(provider: string, day: string, delta: { requests: number; inputTokens: number; outputTokens: number }): Promise<void>;
  setCooldown(provider: string, until: number | null, level: number): Promise<void>;
}

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Next 00:00 UTC (= 08:00 Manila): when free quotas reset (plan §16). */
export const nextUtcMidnight = (ms: number) => {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
};

/** In-memory store: tests, and BYOK mode on the phone (Phase 4). */
export class MemoryUsageStore implements UsageStore {
  private usage = new Map<string, { requests: number; tokens: number }>();
  private cooldown = new Map<string, { until: number | null; level: number }>();
  async get(provider: string, day: string): Promise<UsageState> {
    const u = this.usage.get(`${provider}:${day}`) ?? { requests: 0, tokens: 0 };
    const c = this.cooldown.get(provider) ?? { until: null, level: 0 };
    return { ...u, cooldownUntil: c.until, cooldownLevel: c.level };
  }
  async record(provider: string, day: string, d: { requests: number; inputTokens: number; outputTokens: number }) {
    const key = `${provider}:${day}`;
    const u = this.usage.get(key) ?? { requests: 0, tokens: 0 };
    this.usage.set(key, { requests: u.requests + d.requests, tokens: u.tokens + d.inputTokens + d.outputTokens });
  }
  async setCooldown(provider: string, until: number | null, level: number) {
    this.cooldown.set(provider, { until, level });
  }
}
