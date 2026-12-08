import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { isBackendConfigured } from "@/config/env";
import { db, getMeta, setMeta } from "@/data/local/db";
import { supabase } from "@/data/remote/supabase";
import { claimLocalData, wipeLocalData } from "@/data/repos/account";
import { seedSampleSubjectIfEmpty } from "@/data/seed/sampleSubject";
import { setCurrentUserId } from "@/data/session";
import { startSync, stopSync, syncNow } from "@/data/sync/syncController";

import { disablePush, refreshPush } from "../push/push";
import { deleteAccountRemote } from "./deleteAccount";
import { signOutRemote } from "./authService";

/**
 * Auth + data-ownership lifecycle.
 *  - "signed-in": rows belong to the auth uid; background sync runs.
 *  - "local": the student chose "Use without an account" (or the backend isn't configured);
 *    everything works on this device, nothing leaves it.
 *  - "signed-out": show the sign-in screen.
 * The session is read from storage, so signed-in students open the app offline too.
 */
type AuthState = "loading" | "signed-in" | "local" | "signed-out";

type AuthContextValue = {
  state: AuthState;
  session: Session | null;
  email: string | null;
  continueLocally: () => Promise<void>;
  signOut: () => Promise<{ unsynced: number }>;
  /** Deletes the account (if signed in) and everything on this device. Throws if the server can't be reached. */
  deleteEverything: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const LOCAL_MODE_KEY = "auth.localMode";

let enteredUserId: string | null = null;

async function enterSignedIn(session: Session) {
  if (enteredUserId === session.user.id) return; // INITIAL_SESSION + SIGNED_IN both fire on load
  enteredUserId = session.user.id;
  setCurrentUserId(session.user.id);
  await claimLocalData(session.user.id);
  await setMeta(LOCAL_MODE_KEY, false);
  await startSync();
  await seedSampleSubjectIfEmpty(); // after the first pull, so an existing library isn't duplicated
  void refreshPush();
}

async function enterLocal() {
  enteredUserId = null;
  setCurrentUserId(null);
  stopSync();
  await seedSampleSubjectIfEmpty();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>("loading");
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const localMode = !isBackendConfigured || (await getMeta<boolean>(LOCAL_MODE_KEY, false));
      const current = supabase ? (await supabase.auth.getSession()).data.session : null;
      if (cancelled) return;
      if (current) {
        setSession(current);
        await enterSignedIn(current);
        setState("signed-in");
      } else if (localMode) {
        await enterLocal();
        setState("local");
      } else {
        setState("signed-out");
      }
    })();

    const sub = supabase?.auth.onAuthStateChange((event, next) => {
      if (event === "SIGNED_IN" && next) {
        setSession(next);
        void enterSignedIn(next).then(() => setState("signed-in"));
      } else if (event === "TOKEN_REFRESHED" && next) {
        setSession(next);
      } else if (event === "SIGNED_OUT") {
        setSession(null);
      }
    });
    return () => {
      cancelled = true;
      sub?.data.subscription.unsubscribe();
    };
  }, []);

  const continueLocally = useCallback(async () => {
    await setMeta(LOCAL_MODE_KEY, true);
    await enterLocal();
    setState("local");
  }, []);

  /** Back to a clean device: nothing of the student's stays. */
  const leave = useCallback(async () => {
    stopSync();
    await signOutRemote();
    await wipeLocalData();
    await setMeta(LOCAL_MODE_KEY, false);
    setCurrentUserId(null);
    enteredUserId = null;
    setSession(null);
    setState(isBackendConfigured ? "signed-out" : "local");
  }, []);

  const signOut = useCallback(async () => {
    await syncNow(); // last chance to upload queued changes
    const unsynced = await db.outbox.count();
    await disablePush().catch(() => undefined); // the next person on this phone must not get your reminders
    await leave();
    return { unsynced };
  }, [leave]);

  const userId = session?.user.id ?? null;
  const deleteEverything = useCallback(async () => {
    if (userId) await deleteAccountRemote(userId); // throws before anything local is touched
    await disablePush().catch(() => undefined);
    await leave();
  }, [leave, userId]);

  const value = useMemo<AuthContextValue>(
    () => ({ state, session, email: session?.user.email ?? null, continueLocally, signOut, deleteEverything }),
    [state, session, continueLocally, signOut, deleteEverything],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
