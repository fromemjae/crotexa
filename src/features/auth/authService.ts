import type { Session } from "@supabase/supabase-js";

import { LEGAL, LIMITS } from "@/config/app";
import { supabase } from "@/data/remote/supabase";

/**
 * Auth flows (plan §13): email OTP first, password as the fallback when the code doesn't
 * arrive (free SMTP tiers have low hourly limits). Errors are rewritten in plain words.
 */

function requireClient() {
  if (!supabase) throw new Error("Sign-in isn't set up on this build yet. You can keep using Cortexa on this device.");
  return supabase;
}

function friendly(message: string): string {
  if (/rate limit|too many/i.test(message)) return "Too many tries. Wait a minute, or sign in with a password.";
  if (/invalid login credentials/i.test(message)) return "That email and password don't match.";
  if (/token has expired|otp.*(expired|invalid)|invalid.*token/i.test(message)) return "That code is wrong or has expired. Ask for a new one.";
  if (/email not confirmed/i.test(message)) return "Confirm your email first: check your inbox for the code.";
  if (/user already registered/i.test(message)) return "That email already has an account. Sign in instead.";
  if (/fetch|network|load failed/i.test(message)) return "Can't reach the server. Check your connection and try again.";
  return message;
}

export function normaliseEmail(email: string): string {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error("Enter a valid email address.");
  return e;
}

/** Saved with a new account: which Terms and Privacy Notice the student accepted, and when (RA 10173). */
const consent = () => ({ consent_version: LEGAL.version, consent_at: new Date().toISOString() });

/** `captchaToken`: the Turnstile token when bot protection is on (plan §13). */
export async function sendOtp(email: string, captchaToken?: string | null): Promise<void> {
  const { error } = await requireClient().auth.signInWithOtp({
    email: normaliseEmail(email),
    options: { shouldCreateUser: true, data: consent(), ...(captchaToken ? { captchaToken } : {}) },
  });
  if (error) throw new Error(friendly(error.message));
}

export async function verifyOtp(email: string, code: string): Promise<Session> {
  const token = code.replace(/\D/g, "");
  if (token.length !== LIMITS.otpLength) throw new Error(`Enter the ${LIMITS.otpLength}-digit code from the email.`);
  const { data, error } = await requireClient().auth.verifyOtp({ email: normaliseEmail(email), token, type: "email" });
  if (error || !data.session) throw new Error(friendly(error?.message ?? "Couldn't verify that code."));
  return data.session;
}

export async function signInWithPassword(email: string, password: string, captchaToken?: string | null): Promise<Session> {
  const { data, error } = await requireClient().auth.signInWithPassword({ email: normaliseEmail(email), password, ...(captchaToken ? { options: { captchaToken } } : {}) });
  if (error || !data.session) throw new Error(friendly(error?.message ?? "Couldn't sign in."));
  return data.session;
}

export async function signUpWithPassword(email: string, password: string, captchaToken?: string | null): Promise<Session | null> {
  if (password.length < LIMITS.passwordMin) throw new Error(`Use at least ${LIMITS.passwordMin} characters.`);
  const { data, error } = await requireClient().auth.signUp({ email: normaliseEmail(email), password, options: { data: consent(), ...(captchaToken ? { captchaToken } : {}) } });
  if (error) throw new Error(friendly(error.message));
  return data.session; // null when email confirmation is required
}

export async function signOutRemote(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut({ scope: "local" });
}
