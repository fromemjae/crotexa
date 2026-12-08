import { Platform } from "react-native";

import { env } from "@/config/env";
import { PUSH } from "@/config/push";
import { db, getMeta, setMeta } from "@/data/local/db";
import { patchRow, putRows } from "@/data/local/mutations";
import { supabase } from "@/data/remote/supabase";
import type { Lesson, Profile } from "@/data/types";
import { installEnv } from "@/lib/platform/installEnv";
import { nowIso } from "@/lib/time";
import { b64urlDecode, b64urlEncode } from "@/push/webpush";

/**
 * Web push on this device (plan §8.D, §8.H). Optional everywhere: without it the same news shows
 * as a banner on the next open (plan §4). The subscription is device state, not study data, so it
 * goes straight to the server; the reminder time is part of the synced profile.
 */
export type PushSupport = "ready" | "needs_install" | "blocked" | "signed_out" | "unavailable";

const ENABLED_KEY = "push.enabled";
export const UNSEEN_KEY = "ready.unseen";

export function pushSupport(signedIn: boolean): PushSupport {
  if (Platform.OS !== "web" || typeof window === "undefined" || !env.vapidPublicKey || !supabase) return "unavailable";
  const where = installEnv();
  if (where.platform === "ios" && !where.standalone) return "needs_install"; // Safari tabs have no push
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unavailable";
  if (!signedIn) return "signed_out";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, no) => setTimeout(() => no(new Error("The app isn't fully installed yet. Reload and try again.")), 10_000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

async function subscribeAndRegister(): Promise<void> {
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with an older server key can't be used any more.
  const key = sub?.options.applicationServerKey;
  if (sub && key && b64urlEncode(new Uint8Array(key)) !== env.vapidPublicKey) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlDecode(env.vapidPublicKey!) });
  const { endpoint, keys } = sub.toJSON();
  const { error } = await supabase!.rpc("register_push", { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_max_devices: PUSH.maxDevicesPerUser });
  if (error) throw new Error("Couldn't turn on notifications. Check your connection and try again.");
}

/** Must be called from a tap (browsers require it). Throws with a message for the student. */
export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(permission === "denied" ? "Notifications are blocked for Cortexa. You can allow them in your phone's settings." : "Notifications weren't turned on.");
  await subscribeAndRegister();
  await setMeta(ENABLED_KEY, true);
}

/** Turns push off here. Works offline: the dead subscription is removed at the next send. */
export async function disablePush(): Promise<void> {
  await setMeta(ENABLED_KEY, false);
  if (Platform.OS !== "web" || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription();
  if (!sub) return;
  await supabase?.from("push_subscriptions").delete().eq("endpoint", sub.endpoint).then(undefined, () => undefined);
  await sub.unsubscribe().catch(() => false);
}

/** On app start: browsers may silently replace a subscription, so register the current one. */
export async function refreshPush(): Promise<void> {
  if (!(await getMeta<boolean>(ENABLED_KEY, false)) || pushSupport(true) !== "ready" || Notification.permission !== "granted") return;
  await subscribeAndRegister().catch(() => undefined); // offline: next start
}

export const loadPushEnabled = async () =>
  (await getMeta<boolean>(ENABLED_KEY, false)) && typeof Notification !== "undefined" && Notification.permission === "granted";

export async function setDailyReminder(userId: string, time: string | null): Promise<void> {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Manila";
  const patch = { daily_reminder_time: time, timezone };
  if (await patchRow<Profile>("profiles", userId, patch)) return;
  const now = nowIso(); // profile not pulled yet
  await putRows<Profile>("profiles", [{ id: userId, display_name: null, output_language: "en", created_at: now, updated_at: now, ...patch }]);
}

/** A reviewer just finished: banner on Today until opened, plus a notification if the app is in the background. */
export async function announceReady(lesson: Pick<Lesson, "id" | "title">): Promise<void> {
  const unseen = await getMeta<string[]>(UNSEEN_KEY, []);
  await setMeta(UNSEEN_KEY, [...unseen.filter((x) => x !== lesson.id), lesson.id]);
  if (Platform.OS !== "web" || typeof document === "undefined" || document.visibilityState !== "hidden" || !(await loadPushEnabled())) return;
  const reg = await navigator.serviceWorker.getRegistration();
  await reg?.showNotification("Reviewer ready", { body: lesson.title, tag: `ready-${lesson.id}`, data: { url: `/lesson/${lesson.id}` } }).catch(() => undefined);
}

export async function markReadySeen(lessonId: string): Promise<void> {
  const unseen = await getMeta<string[]>(UNSEEN_KEY, []);
  if (unseen.includes(lessonId)) await setMeta(UNSEEN_KEY, unseen.filter((x) => x !== lessonId));
}

/** Finished lessons the student hasn't opened yet (newest last). */
export async function unseenReady(): Promise<Lesson[]> {
  const rows = await db.lessons.bulkGet(await getMeta<string[]>(UNSEEN_KEY, []));
  return rows.filter((l): l is Lesson => l?.status === "ready");
}
