import { useRouter } from "expo-router";
import { CloudOff, HardDrive, TriangleAlert } from "@/ui/icons";

import { isBackendConfigured } from "@/config/env";
import { syncStatus } from "@/data/sync/syncStatus";
import { useAuth } from "@/features/auth/AuthProvider";
import { useOnline } from "@/lib/platform/network";
import { Banner } from "@/ui/Banner";

/**
 * Fallback-matrix messages (plan §4) that belong on the home screen. At most one shows,
 * most important first.
 */
export function StatusBanners() {
  const { state } = useAuth();
  const { phase, lastError } = syncStatus.use();
  const online = useOnline();
  const router = useRouter();

  if (state === "signed-in" && (!online || phase === "offline")) {
    return (
      <Banner
        icon={CloudOff}
        tone="warning"
        title="Offline mode"
        body="Your progress will sync later. Everything you study here is saved on this device."
      />
    );
  }
  if (state === "signed-in" && phase === "error") {
    return (
      <Banner
        icon={TriangleAlert}
        tone="danger"
        title="Some changes didn't sync"
        body={lastError ?? "They're kept on this device and will retry."}
      />
    );
  }
  if (state === "local" && isBackendConfigured) {
    return (
      <Banner
        icon={HardDrive}
        title="Saved on this device only"
        body="Sign in to back up your subjects and study on other devices."
        action={{ label: "Sign in to sync", onPress: () => router.push("/sign-in") }}
      />
    );
  }
  return null;
}
