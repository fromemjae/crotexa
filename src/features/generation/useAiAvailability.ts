import { useEffect, useState } from "react";

import { useAuth } from "@/features/auth/AuthProvider";
import { useOnline } from "@/lib/platform/network";

import { byokState } from "@/features/byok/byokKey";

import { aiMode } from "./aiClient";
import type { AiAvailability } from "./relayClient";

/** Whether AI can be used right now: the student's own key, or the shared relay (signed in, online). */
export function useAiAvailability(): AiAvailability | null {
  const { state } = useAuth();
  const online = useOnline();
  const { hasKey } = byokState.use();
  const [value, setValue] = useState<AiAvailability | null>(null);
  useEffect(() => {
    let live = true;
    void aiMode().then((m) => live && setValue(m.availability));
    return () => {
      live = false;
    };
  }, [state, online, hasKey]);
  return value;
}
