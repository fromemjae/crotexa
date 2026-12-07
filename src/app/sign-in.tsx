import { useRouter } from "expo-router";
import { ArrowRight, KeyRound, Mail } from "@/ui/icons";
import { useState } from "react";
import { View } from "react-native";

import { APP, LIMITS } from "@/config/app";
import { useAuth } from "@/features/auth/AuthProvider";
import { sendOtp, signInWithPassword, signUpWithPassword, verifyOtp } from "@/features/auth/authService";
import { TurnstileWidget, useTurnstile } from "@/features/auth/Turnstile";
import { Button } from "@/ui/Button";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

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
  const captcha = useTurnstile();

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
      if (!captcha.ready) throw new Error("Finish the security check first.");
      await sendOtp(email, captcha.token);
      setStep("code");
      setNotice(`We sent a ${LIMITS.otpLength}-digit code to ${email.trim()}.`);
    });

  const submitCode = () => run(async () => void (await verifyOtp(email, code)));

  const submitPassword = () =>
    run(async () => {
      if (creating) {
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
      <View className="w-full max-w-[420px] flex-1 justify-center gap-8 self-center py-10">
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
                className="font-mono text-[22px] tracking-[6px]"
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
            <Button label="Use without an account" variant="secondary" onPress={() => void continueLocally()} fullWidth />
          )}
          <Text variant="caption" tone="muted">
            By continuing you agree to the Terms and Privacy Notice (RA 10173). You must be 13 or older. We
            store only what you add; you can export or delete it at any time.
          </Text>
        </View>
      </View>
    </Screen>
  );
}
