import { useState } from "react";

import { relayErrorMessage } from "../generation/relayClient";
import { regenerateItem } from "./itemActions";

/** Runs a single-item regeneration with busy + plain-language error state. */
export function useRegenerate() {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (itemType: "flashcard" | "question", id: string, reason: string | null = null) => {
    setBusyId(id);
    setError(null);
    try {
      await regenerateItem(itemType, id, reason);
    } catch (e) {
      setError(relayErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  };
  return { busyId, error, run, clearError: () => setError(null) };
}
