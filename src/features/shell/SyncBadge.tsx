import { syncStatus, type SyncPhase } from "@/data/sync/syncStatus";
import { useOnline } from "@/lib/platform/network";
import { StatusBadge, type BadgeTone } from "@/ui/StatusBadge";

const LABELS: Record<SyncPhase, { label: string; tone: BadgeTone }> = {
  "local-only": { label: "On this device", tone: "neutral" },
  offline: { label: "Offline", tone: "warning" },
  syncing: { label: "Syncing", tone: "accent" },
  synced: { label: "Synced", tone: "success" },
  pending: { label: "Waiting to sync", tone: "accent" },
  error: { label: "Sync issue", tone: "danger" },
};

/** Always-visible, quiet sync state for the page header. */
export function SyncBadge() {
  const { phase, pending } = syncStatus.use();
  const online = useOnline();
  // Changes made since the last sync are still waiting, even if that sync succeeded.
  const settled: SyncPhase = phase === "synced" && pending > 0 ? "pending" : phase;
  const effective: SyncPhase = !online && phase !== "local-only" ? "offline" : settled;
  const { label, tone } = LABELS[effective];
  const suffix = pending > 0 && effective !== "local-only" ? ` · ${pending}` : "";
  return <StatusBadge label={label + suffix} tone={tone} pulse={effective === "syncing"} />;
}
