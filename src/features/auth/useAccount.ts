import { useLiveQuery } from "dexie-react-hooks";

import { db } from "@/data/local/db";
import { nameOf } from "@/data/repos/profile";

import { useAuth } from "./AuthProvider";

/** Who is signed in, or null. The name comes from the synced profile, so it works offline too. */
export function useAccount(): { userId: string; name: string; email: string | null } | null {
  const { state, session, email } = useAuth();
  const userId = state === "signed-in" ? (session?.user.id ?? null) : null;
  const profile = useLiveQuery(async () => (userId ? ((await db.profiles.get(userId)) ?? null) : null), [userId]);
  return userId ? { userId, name: nameOf(profile, email), email } : null;
}
