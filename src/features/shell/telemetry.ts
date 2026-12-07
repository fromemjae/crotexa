import { TELEMETRY } from "@/config/telemetry";
import { getMeta, setMeta } from "@/data/local/db";
import { supabase } from "@/data/remote/supabase";
import { newId } from "@/lib/id";
import { onReconnect } from "@/lib/platform/network";
import { createTelemetry, posthogSink, sentrySink } from "@/lib/telemetry";

/** The app's telemetry instance: Sentry / PostHog when configured, Supabase tables otherwise. */

async function signedInUser(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

let deviceId: string | null = null;
async function ids() {
  if (!deviceId) {
    deviceId = await getMeta<string | null>("device.id", null);
    if (!deviceId) {
      deviceId = newId();
      await setMeta("device.id", deviceId);
    }
  }
  return { userId: await signedInUser(), deviceId };
}

export const telemetry = createTelemetry(
  {
    primaryError: TELEMETRY.sentryDsn ? sentrySink(TELEMETRY.sentryDsn) : undefined,
    primaryEvent: TELEMETRY.posthogKey ? posthogSink(TELEMETRY.posthogKey, TELEMETRY.posthogHost) : undefined,
    async fallbackError(e, { userId }) {
      if (!supabase || !userId) return false;
      const { error } = await supabase.from("client_errors").insert({ user_id: userId, message: e.message, stack: e.stack, app_version: String(e.context.app_version ?? "") });
      return !error;
    },
    async fallbackEvent(e, { userId }) {
      if (!supabase || !userId) return false;
      const { error } = await supabase.from("events").insert({ user_id: userId, name: e.name, props_json: e.props });
      return !error;
    },
  },
  ids,
);

const SETTING = "telemetry.enabled";
export async function loadTelemetrySetting(): Promise<boolean> {
  const v = await getMeta<boolean>(SETTING, true);
  telemetry.setEnabled(v);
  return v;
}
export async function setTelemetrySetting(v: boolean) {
  await setMeta(SETTING, v);
  telemetry.setEnabled(v);
}

let installed = false;
/** Global handlers for uncaught errors; flushes queued reports on reconnect. Web only. */
export function installTelemetry(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  void loadTelemetrySetting();
  window.addEventListener("error", (ev) => void telemetry.captureError(ev.error ?? ev.message, { source: "window" }));
  window.addEventListener("unhandledrejection", (ev) => void telemetry.captureError(ev.reason, { source: "promise" }));
  onReconnect(() => void telemetry.flush());
}
