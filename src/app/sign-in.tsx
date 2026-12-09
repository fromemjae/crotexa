import { Link, useRouter } from "expo-router";
import { ArrowRight, KeyRound, Mail } from "@/ui/icons";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { APP, LEGAL, LIMITS } from "@/config/app";
import { useAuth } from "@/features/auth/AuthProvider";
import { sendOtp, signInWithPassword, signUpWithPassword, verifyOtp } from "@/features/auth/authService";
import { TurnstileWidget, useTurnstile } from "@/features/auth/Turnstile";
import { InAppBrowserBanner, isInAppBrowser } from "@/features/onboarding/InAppBrowserBanner";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";
import { Toggle } from "@/ui/Toggle";
import { usePageTitle } from "@/ui/usePageTitle";

type Step = "email" | "code" | "password";

/**
 * Sign-in (plan §13): email code first; password as the fallback when the code doesn't arrive;
 * or keep using Cortexa on this device without an account.
 */
export default function SignInScreen() {
  const { state, continueLocally } = useAuth();
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const captcha = useTurnstile();
  usePageTitle("Sign in");

  // This screen stays open to local users ("Sign in to sync"), so choosing local mode must leave it.
  const openedSignedOut = useRef(state === "signed-out");
  useEffect(() => {
    if (state === "local" && openedSignedOut.current) router.replace("/");
  }, [state, router]);

  /** Consent before an account or local library is made (RA 10173). Signing in to an existing account with a password doesn't ask again. */
  const requireConsent = () => {
    if (!agreed) throw new Error("Turn on “I agree” first.");
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
      captcha.reset(); // Turnstile tokens are single-use
    }
  };

  const requestCode = () =>
    run(async () => {
      requireConsent(); // a code also creates an account for a new email
      if (!captcha.ready) throw new Error("Finish the security check first.");
      await sendOtp(email, captcha.token);
      setStep("code");
      setNotice(`We sent a ${LIMITS.otpLength}-digit code to ${email.trim()}.`);
    });

  const submitCode = () => run(async () => void (await verifyOtp(email, code)));

  const submitPassword = () =>
    run(async () => {
      if (creating) {
        requireConsent();
        if (!captcha.ready) throw new Error("Finish the security check first.");
        const session = await signUpWithPassword(email, password, captcha.token);
        if (!session) {
          setStep("code");
          setNotice("Check your email for a code to confirm your account.");
        }
      } else {
        if (!captcha.ready) throw new Error("Finish the security check first.");
        await signInWithPassword(email, password, captcha.token);
      }
    });

  return (
    <Screen>
      <View className="w-full max-w-form flex-1 justify-center gap-8 self-center py-10">
        {isInAppBrowser() ? <InAppBrowserBanner /> : null}
        <View className="gap-3">
          <Text variant="meta" tone="accent">
            {APP.name}
          </Text>
          <Text variant="display">
            {step === "code" ? "Check your email." : step === "password" ? (creating ? "Create your account." : "Sign in with a password.") : "Sign in to keep your library in sync."}
          </Text>
          <Text variant="body" tone="muted">
            {notice ?? "Subjects, cards and progress back up to your account and follow you to any device. Free."}
          </Text>
        </View>

        <View className="gap-4">
          {step !== "code" ? (
            <TextField
              label="Email"
              value={email}
              onChangeText={setEmail}
              placeholder="you@school.edu.ph"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
              returnKeyType={step === "email" ? "send" : "next"}
              onSubmitEditing={step === "email" ? requestCode : undefined}
              error={step === "email" ? error : null}
            />
          ) : null}

          {step !== "code" ? (
            <Toggle label={`I agree, and I'm ${LEGAL.minAge} or older`} hint="To the Terms of Use and Privacy Notice below." value={agreed} onChange={setAgreed} />
          ) : null}

          <TurnstileWidget t={captcha} />
          {captcha.failed ? (
            <Text variant="caption" tone="danger">
              The security check couldn&rsquo;t load. Check your connection and reopen this page.
            </Text>
          ) : null}

          {step === "email" ? (
            <Button label="Email me a code" icon={Mail} loading={busy} onPress={requestCode} fullWidth />
          ) : null}

          {step === "code" ? (
            <>
              <TextField
                label="Code"
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, LIMITS.otpLength))}
                placeholder="123456"
                keyboardType="number-pad"
                inputMode="numeric"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={LIMITS.otpLength}
                className="font-mono text-subtitle tracking-[6px]"
                onSubmitEditing={submitCode}
                autoFocus
                error={error}
              />
              <Button label="Verify code" icon={ArrowRight} loading={busy} onPress={submitCode} fullWidth />
              <View className="flex-row flex-wrap gap-x-1">
                <Button label="Send a new code" variant="ghost" onPress={requestCode} className="-ml-4" />
                <Button
                  label="Didn't get a code? Use password instead"
                  variant="ghost"
                  onPress={() => {
                    setStep("password");
                    setError(null);
                    setNotice(null);
                  }}
                  className="-ml-4"
                />
              </View>
            </>
          ) : null}

          {step === "password" ? (
            <>
              <TextField
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete={creating ? "new-password" : "current-password"}
                hint={creating ? `At least ${LIMITS.passwordMin} characters.` : undefined}
                onSubmitEditing={submitPassword}
                error={error}
              />
              <Button
                label={creating ? "Create account" : "Sign in"}
                icon={KeyRound}
                loading={busy}
                onPress={submitPassword}
                fullWidth
              />
              <Button
                label={creating ? "I already have an account" : "New here? Create an account"}
                variant="ghost"
                onPress={() => setCreating((c) => !c)}
                className="-ml-4 self-start"
              />
            </>
          ) : null}

          {step === "email" ? (
            <Button
              label="Use a password instead"
              variant="ghost"
              onPress={() => setStep("password")}
              className="-ml-4 self-start"
            />
          ) : null}
        </View>

        <View className="gap-3 border-t border-hairline pt-6">
          {state === "local" ? (
            <Button label="Back to my library" variant="secondary" onPress={() => router.back()} fullWidth />
          ) : (
            <Button
              label="Use without an account"
              variant="secondary"
              fullWidth
              onPress={() =>
                void run(async () => {
                  requireConsent();
                  await continueLocally();
                })
              }
            />
          )}
          <Text variant="caption" tone="muted">
            AI uses free services that may keep the text you send them, so don&rsquo;t upload personal documents. You can export or
            delete everything at any time.
          </Text>
          <View className="flex-row gap-6">
            <Link href="/terms" className="py-3">
              <Text variant="label" tone="accent">
                Terms of Use
              </Text>
            </Link>
            <Link href="/privacy" className="py-3">
              <Text variant="label" tone="accent">
                Privacy Notice
              </Text>
            </Link>
          </View>
        </View>
      </View>
    </Screen>
  );
}
