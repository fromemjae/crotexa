import caps from "../../../ops/free-tier-caps.json";

import { PROVIDERS, type ProviderConfig } from "@/llm/providers.config";

/**
 * Admin usage page (plan §9, §17): free-tier usage against caps, with alerts at 80%.
 * Supabase caps come from ops/free-tier-caps.json (the same file the daily alert workflow
 * reads); provider budgets from src/llm/providers.config.ts.
 */
export type AdminOverview = {
  generated_at: string;
  providers: { provider: string; requests: number; tokens: number; cooldown_until: string | null }[];
  jobs_24h: Record<string, number>;
  users_at_upload_limit_today: number;
  errors_24h: number;
  recent_errors: { message: string; at: string }[];
  events_24h: Record<string, number>;
  database_bytes: number;
  storage_bytes: number;
  monthly_active_users: number;
  total_users: number;
};

export type Meter = { id: string; label: string; used: number; cap: number; unit: "bytes" | "count" | "tokens"; fraction: number; alert: boolean };
export type Caps = { alertAtFraction: number; supabase: { databaseBytes: number; storageBytes: number; monthlyActiveUsers: number } };

export const FREE_TIER_CAPS = caps as Caps;

const meter = (id: string, label: string, used: number, cap: number, unit: Meter["unit"], at: number): Meter => {
  const fraction = cap > 0 ? used / cap : 0;
  return { id, label, used, cap, unit, fraction, alert: fraction >= at };
};

export function usageMeters(o: AdminOverview, c: Caps = FREE_TIER_CAPS, providers: readonly ProviderConfig[] = PROVIDERS): { supabase: Meter[]; providers: Meter[] } {
  const at = c.alertAtFraction;
  const supabase = [
    meter("db", "Database", o.database_bytes, c.supabase.databaseBytes, "bytes", at),
    meter("storage", "File storage", o.storage_bytes, c.supabase.storageBytes, "bytes", at),
    meter("mau", "Monthly active users", o.monthly_active_users, c.supabase.monthlyActiveUsers, "count", at),
  ];
  const prov: Meter[] = [];
  for (const p of providers.filter((x) => x.enabled)) {
    const u = o.providers.find((x) => x.provider === p.id) ?? { requests: 0, tokens: 0 };
    prov.push(meter(`${p.id}:req`, `${p.id} requests`, u.requests, p.dailyRequests, "count", at));
    prov.push(meter(`${p.id}:tok`, `${p.id} tokens`, u.tokens, p.dailyTokens, "tokens", at));
  }
  return { supabase, providers: prov };
}

/** Share of generation jobs pushed to "tomorrow" (plan §15: above 10% → promote BYOK). */
export function deferredRate(jobs: Record<string, number>): number | null {
  const total = Object.values(jobs).reduce((a, b) => a + b, 0);
  return total ? (jobs.deferred ?? 0) / total : null;
}

export const DEFERRED_RATE_ALERT = 0.1;

export function formatAmount(n: number, unit: Meter["unit"]): string {
  if (unit === "bytes") {
    const mb = n / 1_048_576;
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
  }
  if (unit === "tokens" && n >= 1000) return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${Math.round(n / 1000)}K`;
  return n.toLocaleString("en-US");
}
