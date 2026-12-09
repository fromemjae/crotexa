import { nowIso } from "@/lib/time";

import { db, type CortexaDB } from "../local/db";
import { patchRow, putRows } from "../local/mutations";
import type { Profile } from "../types";

/** Changes the signed-in student's profile; creates the row if it hasn't been pulled yet. */
export async function updateProfile(
  userId: string,
  patch: Partial<Pick<Profile, "display_name" | "daily_reminder_time" | "timezone">>,
  database: CortexaDB = db,
): Promise<void> {
  if (await patchRow<Profile>("profiles", userId, patch, database)) return;
  const now = nowIso();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Manila";
  await putRows<Profile>("profiles", [{ id: userId, display_name: null, output_language: "en", daily_reminder_time: null, timezone, created_at: now, updated_at: now, ...patch }], database);
}

/** The name to show: the one the student chose, otherwise the part of their email before the @. */
export function nameOf(profile: Pick<Profile, "display_name"> | null | undefined, email: string | null): string {
  return profile?.display_name?.trim() || email?.split("@")[0] || "Student";
}
