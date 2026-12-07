import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";

import { env } from "@/config/env";
import { useTheme } from "@/theme/ThemeProvider";

/**
 * Cloudflare Turnstile (plan §13, free, no card) for sign-in and sign-up. Active only when
 * EXPO_PUBLIC_TURNSTILE_SITE_KEY is set; Supabase Auth verifies the token (its CAPTCHA setting
 * holds the secret), so there is no server code. Tokens are single-use: reset after each try.
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const turnstileEnabled = Platform.OS === "web" && Boolean(env.turnstileSiteKey);

export function useTurnstile() {
  const [token, setToken] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const widget = useRef<string | null>(null);
  const reset = useCallback(() => {
    setToken(null);
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, []);
  return { enabled: turnstileEnabled, token, setToken, failed, setFailed, widget, reset, ready: !turnstileEnabled || Boolean(token) };
}

/** The widget itself; renders nothing unless Turnstile is configured. */
export function TurnstileWidget({ t }: { t: ReturnType<typeof useTurnstile> }) {
  const { scheme } = useTheme();
  const hostId = "cx-turnstile";
  const { setToken, setFailed, widget } = t;
  useEffect(() => {
    if (!turnstileEnabled) return;
    let cancelled = false;
    void loadTurnstile()
      .then((api) => {
        const el = document.getElementById(hostId);
        if (cancelled || !el) return;
        widget.current = api.render(el, {
          sitekey: env.turnstileSiteKey,
          theme: scheme === "dark" ? "dark" : "light",
          size: "flexible",
          callback: (tok: string) => setToken(tok),
          "expired-callback": () => setToken(null),
          "error-callback": () => setFailed(true),
        });
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [scheme, setToken, setFailed, widget]);
  if (!turnstileEnabled) return null;
  return <View nativeID={hostId} className="min-h-[65px] w-full" accessibilityLabel="Security check" />;
}
