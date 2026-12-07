/**
 * Monotonic ISO timestamp for `updated_at`: never repeats or goes backwards within a session,
 * so two quick edits to the same row always order correctly under last-write-wins.
 */
let last = 0;
export function nowIso(): string {
  const t = Math.max(Date.now(), last + 1);
  last = t;
  return new Date(t).toISOString();
}

/** Current UTC calendar day, "YYYY-MM-DD" (free AI quotas reset at UTC midnight). */
export function utcDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
