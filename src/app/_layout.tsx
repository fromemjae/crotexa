import "@/theme/global.css";
import "@/theme/webStyles";

import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AuthProvider, useAuth } from "@/features/auth/AuthProvider";
import { requestPersistentStorage } from "@/lib/platform/storagePersist";
import { registerServiceWorker } from "@/lib/platform/serviceWorker";
import { setMeta } from "@/data/local/db";
import { appFonts } from "@/theme/fonts";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";

registerServiceWorker();

function Splash() {
  const { colors } = useTheme();
  return (
    <View className="flex-1 items-center justify-center bg-paper" accessibilityLabel="Loading Cortexa">
      <ActivityIndicator color={colors.accent} />
    </View>
  );
}

function RootNavigator() {
  const { state } = useAuth();
  const { scheme } = useTheme();
  if (state === "loading") return <Splash />;
  const inApp = state === "signed-in" || state === "local";
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { flex: 1 } }}>
        <Stack.Protected guard={inApp}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="subject/[id]" />
          <Stack.Screen name="lesson/[id]" />
        </Stack.Protected>
        {/* Reachable signed out, and from local mode ("Sign in to sync"). */}
        <Stack.Protected guard={state !== "signed-in"}>
          <Stack.Screen name="sign-in" options={{ animation: "fade" }} />
        </Stack.Protected>
      </Stack>
    </>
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
