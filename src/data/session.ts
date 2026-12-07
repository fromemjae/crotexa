import { LOCAL_USER_ID } from "./types";

/**
 * The user whose rows new writes belong to: the Supabase auth uid when signed in, otherwise
 * LOCAL_USER_ID (offline/no-account use; claimed on first sign-in). Set by AuthProvider.
 */
let currentUserId: string = LOCAL_USER_ID;

export function getCurrentUserId(): string {
  return currentUserId;
}

export function setCurrentUserId(id: string | null): void {
  currentUserId = id ?? LOCAL_USER_ID;
}
