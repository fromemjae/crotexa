import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/features/auth/AuthProvider";

import { telemetry } from "../shell/telemetry";

import { disablePush, enablePush, loadPushEnabled, pushSupport } from "./push";

export function usePush() {
  const { state } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void loadPushEnabled().then(setEnabled);
  }, []);

  /** Call straight from a tap: the permission prompt needs it. */
  const toggle = useCallback(async (on: boolean): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      await (on ? enablePush() : disablePush());
      setEnabled(on);
      if (on) void telemetry.track("push_enabled");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change notifications.");
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  return { support: pushSupport(state === "signed-in"), enabled, busy, error, toggle };
}
