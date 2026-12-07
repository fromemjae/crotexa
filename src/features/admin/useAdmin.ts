import { useCallback, useEffect, useState } from "react";

import { RELAY } from "@/config/relay";
import { supabase } from "@/data/remote/supabase";
import { useAuth } from "@/features/auth/AuthProvider";

import type { AdminOverview } from "./usage";

/** True only for accounts with app_metadata.role = "admin" (checked again by the server). */
export function useIsAdmin(): boolean {
  const { state } = useAuth();
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (state !== "signed-in" || !supabase) return;
    let live = true;
    void supabase.rpc("is_admin").then(({ data }) => live && setAdmin(data === true));
    return () => {
      live = false;
    };
  }, [state]);
  return state === "signed-in" && admin;
}

type Loaded = { data: AdminOverview | null; error: string | null };

async function fetchOverview(): Promise<Loaded> {
  if (!supabase) return { data: null, error: "Supabase isn't configured in this build." };
  const { data, error } = await supabase.rpc("admin_overview", { p_upload_limit: RELAY.userDaily.uploads });
  if (error) return { data: null, error: error.code === "42501" ? "This account isn't an admin." : error.message };
  return { data: data as AdminOverview, error: null };
}

export function useAdminOverview() {
  const [state, setState] = useState<Loaded & { loading: boolean }>({ data: null, error: null, loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    void fetchOverview().then((r) => live && setState({ ...r, loading: false }));
    return () => {
      live = false;
    };
  }, [tick]);
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    setTick((t) => t + 1);
  }, []);
  return { ...state, reload };
}
