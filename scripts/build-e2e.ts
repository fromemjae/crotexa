#!/usr/bin/env node
/**
 * Builds dist-e2e for Playwright: the production export, pointed at the fake backend in
 * tests/e2e/backend.ts. Real environment values win over .env, so no real service is contacted.
 */
import { execFileSync } from "node:child_process";

const API = "http://localhost:4174";
const env = {
  ...process.env,
  EXPO_PUBLIC_SUPABASE_URL: API,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: "e2e-anon-key",
  EXPO_PUBLIC_RELAY_PRIMARY_URL: `${API}/relay-a`,
  EXPO_PUBLIC_RELAY_BACKUP_URL: `${API}/relay-b`,
  EXPO_PUBLIC_SENTRY_DSN: "",
  EXPO_PUBLIC_POSTHOG_KEY: "",
  EXPO_PUBLIC_TURNSTILE_SITE_KEY: "",
  EXPO_PUBLIC_VAPID_PUBLIC_KEY: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", // RFC 8291 example key
  EXPO_PUBLIC_PRIVACY_CONTACT: "privacy@example.com",
  EXPO_BASE_URL: "",
};
const run = (...args: string[]) => execFileSync(args[0]!, args.slice(1), { stdio: "inherit", env });
run("node", "scripts/vendor.ts");
run("npx", "expo", "export", "-p", "web", "--output-dir", "dist-e2e", "--clear"); // --clear: cached modules keep old EXPO_PUBLIC_ values
run("node", "scripts/postexport.ts", "dist-e2e");
