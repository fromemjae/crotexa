import { useLiveQuery } from "dexie-react-hooks";
import { useRouter } from "expo-router";
import { ChartColumn, FileText, LogIn, LogOut, RefreshCw } from "@/ui/icons";
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";

import { APP } from "@/config/app";
import { isBackendConfigured } from "@/config/env";
import { db, getMeta } from "@/data/local/db";
import { syncNow } from "@/data/sync/syncController";
import { syncStatus } from "@/data/sync/syncStatus";
import { useIsAdmin } from "@/features/admin/useAdmin";
import { useAuth } from "@/features/auth/AuthProvider";
import { NameField } from "@/features/auth/NameField";
import { useAccount } from "@/features/auth/useAccount";
import { BackupSection, DeleteSection } from "@/features/backup/DataSections";
import { ByokSection } from "@/features/byok/ByokSection";
import { InstallRow } from "@/features/onboarding/InstallGuide";
import { NotificationsSection } from "@/features/push/NotificationsSection";
import { PageHeader } from "@/features/shell/PageHeader";
import { SyncBadge } from "@/features/shell/SyncBadge";
import { loadTelemetrySetting, setTelemetrySetting } from "@/features/shell/telemetry";
import { relativeTime } from "@/lib/time";
import { readTextSize, setTextSize, type TextSize } from "@/theme/textSize";
import { useTheme, type ThemePreference } from "@/theme/ThemeProvider";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmSheet } from "@/ui/ConfirmSheet";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { Toggle } from "@/ui/Toggle";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="mb-8 gap-3">
      <Text variant="heading">{title}</Text>
      <Card className="gap-4 p-4">{children}</Card>
    </View>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text variant="body" tone="muted">
        {label}
      </Text>
      {typeof value === "string" ? <Text variant="body">{value}</Text> : value}
    </View>
  );
}

function TelemetryToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void loadTelemetrySetting().then(setOn);
  }, []);
  if (on === null) return null;
  return (
    <Toggle
      label="Send crash reports and usage counts"
      hint="Helps fix bugs. Never includes your files, notes, answers or email: only error messages and counts like “quiz finished”."
      value={on}
      onChange={(v) => {
        setOn(v);
        void setTelemetrySetting(v);
      }}
    />
  );
}

const PERSIST_LABEL: Record<string, string> = {
  persisted: "Protected",
  "best-effort": "Best effort",
  unsupported: "Not available",
};

export default function SettingsScreen() {
  const { state, signOut } = useAuth();
  const account = useAccount();
  const { preference, setPreference } = useTheme();
  const { lastSyncedAt, pending } = syncStatus.use();
  const router = useRouter();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [textSize, setSize] = useState<TextSize>(readTextSize);
  const isAdmin = useIsAdmin();
  const [syncing, setSyncing] = useState(false);
  const persistence = useLiveQuery(() => getMeta<string>("device.storagePersistence", "unsupported"), []);
  const counts = useLiveQuery(async () => ({ subjects: await db.subjects.count(), cards: await db.flashcards.count() }), []);

  return (
    <Screen>
      <PageHeader title="Settings" />

      <Section title="Account">
        {account ? (
          <>
            <NameField userId={account.userId} name={account.name} />
            <Row label="Signed in as" value={<Text variant="body" numberOfLines={1} className="flex-shrink">{account.email ?? "—"}</Text>} />
            <Button label="Sign out" icon={LogOut} variant="secondary" onPress={() => setConfirmSignOut(true)} />
          </>
        ) : (
          <>
            <Text variant="body" tone="muted">
              {isBackendConfigured
                ? "You're using Cortexa without an account. Your subjects stay on this device until you sign in."
                : "This build runs on this device only. Sign-in and sync turn on once the server keys are added."}
            </Text>
            {isBackendConfigured ? <Button label="Sign in to sync" icon={LogIn} onPress={() => router.push("/sign-in")} /> : null}
          </>
        )}
      </Section>

      <InstallRow />

      <Section title="Notifications">
        <NotificationsSection />
      </Section>

      <Section title="Your own free AI key">
        <ByokSection />
      </Section>

      <Section title="Appearance">
        <Text variant="label">Theme</Text>
        <SegmentedControl<ThemePreference>
          label="Theme"
          value={preference}
          onChange={setPreference}
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
        <Text variant="label">Text size</Text>
        <SegmentedControl<TextSize>
          label="Text size"
          value={textSize}
          onChange={(v) => {
            setSize(v);
            setTextSize(v);
          }}
          options={[
            { value: "standard", label: "Standard" },
            { value: "large", label: "Large" },
            { value: "larger", label: "Larger" },
          ]}
        />
      </Section>

      <Section title="Data on this device">
        <Row label="Sync" value={<SyncBadge />} />
        {state === "signed-in" ? (
          <Row label="Last synced" value={lastSyncedAt ? relativeTime(lastSyncedAt) : "Not yet"} />
        ) : null}
        {state === "signed-in" ? <Row label="Waiting to upload" value={String(pending)} /> : null}
        <Row label="Subjects · cards" value={counts ? `${counts.subjects} · ${counts.cards}` : "—"} />
        <Row label="Storage" value={PERSIST_LABEL[persistence ?? "unsupported"] ?? "—"} />
        {state === "signed-in" ? (
          <Button
            label="Sync now"
            icon={RefreshCw}
            variant="secondary"
            loading={syncing}
            onPress={async () => {
              setSyncing(true);
              await syncNow();
              setSyncing(false);
            }}
          />
        ) : null}
      </Section>

      <Section title="Backup">
        <BackupSection />
      </Section>

      <Section title="Privacy">
        <TelemetryToggle />
        <View className="flex-row flex-wrap gap-2">
          <Button label="Privacy Notice" icon={FileText} variant="secondary" onPress={() => router.push("/privacy")} />
          <Button label="Terms of Use" icon={FileText} variant="secondary" onPress={() => router.push("/terms")} />
        </View>
      </Section>

      <Section title={state === "signed-in" ? "Delete account" : "Delete data"}>
        <DeleteSection />
      </Section>

      {isAdmin ? (
        <Section title="Admin">
          <Button label="Free-tier usage" icon={ChartColumn} variant="secondary" onPress={() => router.push("/admin")} />
        </Section>
      ) : null}

      <Section title="About">
        <Row label="Version" value={APP.version} />
        <Text variant="caption" tone="muted">
          {APP.tagline} Free, with no ads and no subscriptions. Your files are read on your phone; only the
          extracted text is kept.
        </Text>
      </Section>

      <ConfirmSheet
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out?"
        description={
          pending > 0
            ? `${pending} change${pending === 1 ? " hasn't" : "s haven't"} uploaded yet. Signing out now removes ${pending === 1 ? "it" : "them"} from this device for good.`
            : "Your library stays in your account. This device's copy is removed."
        }
        confirmLabel="Sign out"
        onConfirm={async () => {
          await signOut();
        }}
      />
    </Screen>
  );
}
