import { PUSH } from "../config/push.ts";
import { supabaseAdmin, type Admin } from "../llm/relay/supabaseAdmin.ts";
import { pushMessage, type PushKind } from "./messages.ts";
import { encryptPayload, vapidAuthorization, type VapidKeys } from "./webpush.ts";

/**
 * One push run (plan §3 "Web Push with self-generated VAPID keys"), called every few minutes by
 * the Cloudflare Worker's cron. The database decides who is due and marks it claimed; this only
 * encrypts and sends. A push that fails is not retried: the app shows the same on next open.
 */
export type PushEnv = Record<string, string | undefined>;
type ClaimedPush = {
  user_id: string;
  kind: PushKind;
  count: number;
  lesson_id?: string | null;
  subscriptions: { id: string; endpoint: string; p256dh: string; auth: string }[];
};
export type PushRun = { claimed: number; sent: number; gone: number; failed: number; skipped?: string };
export type ReviewLimits = { newPerDay: number; maxReviews: number };

export function isAllowedEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:" || u.port !== "" || u.username !== "") return false;
    return (PUSH.allowedHosts as readonly string[]).includes(u.hostname) || PUSH.allowedHostSuffixes.some((s) => u.hostname.endsWith(s));
  } catch {
    return false;
  }
}

export async function runPush(
  env: PushEnv,
  limits: ReviewLimits,
  deps: { fetch?: typeof fetch; now?: () => number; admin?: Admin; log?: (msg: string, data?: unknown) => void } = {},
): Promise<PushRun> {
  const run: PushRun = { claimed: 0, sent: 0, gone: 0, failed: 0 };
  const log = deps.log ?? ((msg: string, data?: unknown) => console.log(JSON.stringify({ msg, data })));
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT)
    return { ...run, skipped: "push is not configured" }; // checked before claiming anything

  const send = deps.fetch ?? (((...a: Parameters<typeof fetch>) => fetch(...a)) as typeof fetch);
  const admin = deps.admin ?? supabaseAdmin(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, send);
  const vapid: VapidKeys = { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT };
  const now = deps.now ?? Date.now;

  const claimed = await admin.rpc<ClaimedPush[]>("claim_due_pushes", {
    p_max_users: PUSH.maxUsersPerRun,
    p_max_devices: PUSH.maxDevicesPerUserPerRun,
    p_window_minutes: PUSH.reminderWindowMinutes,
    p_new_per_day: limits.newPerDay,
    p_max_reviews: limits.maxReviews,
  });
  run.claimed = claimed.length;

  const tokens = new Map<string, Promise<string>>(); // one VAPID token per push service
  const gone: string[] = [];
  await Promise.all(
    claimed.flatMap((p) => {
      const message = pushMessage(p);
      return p.subscriptions.map(async (s) => {
        if (!isAllowedEndpoint(s.endpoint)) return void gone.push(s.id);
        try {
          const origin = new URL(s.endpoint).origin;
          if (!tokens.has(origin)) tokens.set(origin, vapidAuthorization(s.endpoint, vapid, now()));
          const res = await send(s.endpoint, {
            method: "POST",
            headers: {
              authorization: await tokens.get(origin)!,
              "content-encoding": "aes128gcm",
              "content-type": "application/octet-stream",
              ttl: String(PUSH.ttlSeconds),
              urgency: "normal",
              topic: message.tag, // a newer reminder replaces an undelivered older one
            },
            body: await encryptPayload(JSON.stringify(message), s),
            redirect: "manual",
            signal: AbortSignal.timeout(PUSH.sendTimeoutMs),
          });
          if (res.ok) run.sent++;
          else if (res.status === 404 || res.status === 410) gone.push(s.id);
          else {
            run.failed++;
            log("push_refused", { status: res.status, host: new URL(s.endpoint).hostname });
          }
        } catch (e) {
          run.failed++;
          log("push_failed", e instanceof Error ? e.message : String(e));
        }
      });
    }),
  );
  run.gone = gone.length;
  if (gone.length) await admin.rpc("delete_push_subscriptions", { p_ids: gone }).catch((e) => log("push_cleanup_failed", String(e)));
  return run;
}
