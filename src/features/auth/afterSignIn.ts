import { db, getMeta } from "@/data/local/db";

/** A screen to return to after signing in (a shared link opened while signed out). */
export const AFTER_SIGN_IN = "device.afterSignIn";

export async function takeAfterSignIn(): Promise<string | null> {
  const path = await getMeta<string | null>(AFTER_SIGN_IN, null);
  if (path) await db.meta.delete(AFTER_SIGN_IN);
  return path && /^\/shared\/[0-9a-f-]+$/i.test(path) ? path : null;
}
