import { useRouter } from "expo-router";
import { useLiveQuery } from "dexie-react-hooks";

import { CircleCheck, CloudOff, HardDrive, TriangleAlert } from "@/ui/icons";

import { isBackendConfigured } from "@/config/env";
import { syncStatus } from "@/data/sync/syncStatus";
import { useAuth } from "@/features/auth/AuthProvider";
import { InAppBrowserBanner, isInAppBrowser } from "@/features/onboarding/InAppBrowserBanner";
import { unseenReady } from "@/features/push/push";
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
  const ready = useLiveQuery(() => unseenReady(), []);

  if (isInAppBrowser()) return <InAppBrowserBanner />;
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
  // Plan §4: the in-app version of the "Reviewer ready" notification.
  const last = ready?.at(-1);
  if (last) {
    return (
      <Banner
        icon={CircleCheck}
        title={ready!.length === 1 ? "Reviewer ready" : `${ready!.length} reviewers ready`}
        body={last.title}
        action={{ label: "Open reviewer", onPress: () => router.push({ pathname: "/lesson/[id]", params: { id: last.id } }) }}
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
