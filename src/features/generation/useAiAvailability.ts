import { useEffect, useState } from "react";

import { useAuth } from "@/features/auth/AuthProvider";
import { useOnline } from "@/lib/platform/network";

import { aiAvailability, type AiAvailability } from "./relayClient";

/** Whether the shared AI relay can be used right now (configured, signed in, online). */
export function useAiAvailability(): AiAvailability | null {
  const { state } = useAuth();
  const online = useOnline();
  const [value, setValue] = useState<AiAvailability | null>(null);
  useEffect(() => {
    let live = true;
    void aiAvailability().then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [state, online]);
  return value;
}
