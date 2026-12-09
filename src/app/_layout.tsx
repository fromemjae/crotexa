import "@/theme/global.css";
import "@/theme/webStyles";

import { useFonts } from "expo-font";
import { Stack, useRouter, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { takeAfterSignIn } from "@/features/auth/afterSignIn";
import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { startGenerationRunner } from "@/features/generation/generate";
import { PanelShell } from "@/features/shell/SidePanel";
import { installTelemetry, telemetry } from "@/features/shell/telemetry";
import { captureInstallPrompt } from "@/lib/platform/installEnv";
import { requestPersistentStorage } from "@/lib/platform/storagePersist";
import { onNotificationOpen, registerServiceWorker } from "@/lib/platform/serviceWorker";
import { setMeta } from "@/data/local/db";
import { appFonts } from "@/theme/fonts";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";

registerServiceWorker();
installTelemetry();
captureInstallPrompt();

function Splash() {
  const { colors } = useTheme();
  return (
    <View className="flex-1 items-center justify-center bg-paper" role="status" accessibilityLabel="Loading Cortexa">
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

function RootNavigator() {
  const { state } = useAuth();
  const { scheme } = useTheme();
  const inApp = state === "signed-in" || state === "local";
  // Resume reviewer generation left queued by a closed tab or a busy day (plan §6). Local mode
  // runs it too: a student's own Gemini key works without an account.
  useEffect(() => (inApp ? startGenerationRunner() : undefined), [inApp]);
  useEffect(() => {
    if (state === "signed-in") void telemetry.flush(); // reports queued while signed out
  }, [state]);
  const router = useRouter();
  useEffect(() => {
    if (state === "signed-in") void takeAfterSignIn().then((path) => path && router.push(path as Href));
  }, [state, router]);
  useEffect(() => onNotificationOpen((path) => router.push(path as Href)), [router]);
  if (state === "loading") return <Splash />;
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <PanelShell enabled={inApp}>
        <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { flex: 1 } }}>
          <Stack.Protected guard={inApp} redirectTo="/sign-in">
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="subject/[id]/index" />
            <Stack.Screen name="subject/[id]/upload" options={{ animation: "slide_from_bottom" }} />
            <Stack.Screen name="lesson/[id]/index" />
            <Stack.Screen name="lesson/[id]/reviewer" />
            <Stack.Screen name="lesson/[id]/cards" />
            <Stack.Screen name="lesson/[id]/questions" />
            <Stack.Screen name="lesson/[id]/source" />
            <Stack.Screen name="review" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
            <Stack.Screen name="quiz" options={{ animation: "slide_from_bottom", gestureEnabled: false }} />
            <Stack.Screen name="attempt/[id]" />
            <Stack.Screen name="search" options={{ animation: "fade" }} />
            <Stack.Screen name="admin" />
          </Stack.Protected>
          {/* Reachable signed out, and from local mode ("Sign in to sync"). */}
          <Stack.Protected guard={state !== "signed-in"} redirectTo="/">
            <Stack.Screen name="sign-in" options={{ animation: "fade" }} />
          </Stack.Protected>
          {/* Open to everyone, so the guards above need redirectTo (the default is any open screen). */}
          <Stack.Screen name="privacy" />
          <Stack.Screen name="terms" />
          <Stack.Screen name="shared/[id]" />
        </Stack>
      </PanelShell>
    </>
  );
}

/** Last-resort screen for a render crash: reports it (scrubbed) and offers a reload. */
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => {
    void telemetry.captureError(error, { source: "render" });
  }, [error]);
  return (
    <View className="flex-1 items-center justify-center gap-4 bg-paper p-8" role="alert">
      <Text variant="title" className="text-center">
        Something went wrong on this screen.
      </Text>
      <Text variant="body" tone="muted" className="max-w-measure text-center">
        Your study data is safe on this phone. Try again, or go back to your dashboard.
      </Text>
      <Button label="Try again" onPress={() => void retry()} />
      <Button label="Go to Dashboard" variant="ghost" onPress={() => (typeof window !== "undefined" ? window.location.assign(`${(process.env.EXPO_BASE_URL ?? "").replace(/\/$/, "")}/`) : undefined)} />
    </View>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(appFonts);

  useEffect(() => {
    void requestPersistentStorage().then((r) => setMeta("device.storagePersistence", r));
  }, []);

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        {fontsLoaded || fontError ? (
          <AuthProvider>
            <RootNavigator />
          </AuthProvider>
        ) : (
          <Splash />
        )}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
