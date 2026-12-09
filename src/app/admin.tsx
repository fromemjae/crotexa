import { View } from "react-native";

import { TELEMETRY } from "@/config/telemetry";

import { DEFERRED_RATE_ALERT, deferredRate, formatAmount, usageMeters, FREE_TIER_CAPS, type Meter } from "@/features/admin/usage";
import { ReportedDecks } from "@/features/admin/ReportedDecks";
import { useAdminOverview } from "@/features/admin/useAdmin";
import { useTheme } from "@/theme/ThemeProvider";
import { icons } from "@/theme/tokens";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { RefreshCw, TriangleAlert } from "@/ui/icons";
import { ProgressBar } from "@/ui/ProgressBar";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import { Text } from "@/ui/Text";

const pct = (x: number) => `${Math.round(x * 100)}%`;

function MeterRow({ m }: { m: Meter }) {
  const { colors } = useTheme();
  return (
    <View className="gap-1.5" role="group" accessibilityLabel={`${m.label}: ${formatAmount(m.used, m.unit)} of ${formatAmount(m.cap, m.unit)}, ${pct(m.fraction)}${m.alert ? ", above the alert line" : ""}`}>
      <View className="flex-row items-baseline justify-between gap-3">
        <View className="flex-1 flex-row items-center gap-1.5">
          {m.alert ? <TriangleAlert size={icons.sm} color={colors.warning} strokeWidth={icons.stroke} /> : null}
          <Text variant="label" numberOfLines={1}>
            {m.label}
          </Text>
        </View>
        <Text variant="meta" className="tabular-nums" tone={m.alert ? "warning" : "muted"}>
          {formatAmount(m.used, m.unit)} / {formatAmount(m.cap, m.unit)} · {pct(m.fraction)}
        </Text>
      </View>
      <ProgressBar value={Math.min(1, m.fraction)} label={m.label} />
    </View>
  );
}

/** Admin usage page (plan §9, §17): provider usage today, jobs, errors, free-tier caps. */
export default function AdminScreen() {
  const { data, error, loading, reload } = useAdminOverview();
  const meters = data ? usageMeters(data) : null;
  const alerts = meters ? [...meters.supabase, ...meters.providers].filter((m) => m.alert) : [];
  const deferred = data ? deferredRate(data.jobs_24h) : null;

  return (
    <Screen header={<ScreenHeader eyebrow="Admin" actions={<Button label="Refresh" icon={RefreshCw} variant="ghost" loading={loading} onPress={reload} />} />}>
      <View className="gap-2 pb-6 pt-4">
        <Text variant="display">Free-tier usage</Text>
        <Text variant="caption" tone="muted">
          {data ? `As of ${new Date(data.generated_at).toLocaleString()}. Alerts at ${pct(FREE_TIER_CAPS.alertAtFraction)} of a cap.` : " "}
        </Text>
      </View>
      {error ? (
        <EmptyState title="Can't load usage" body={error} />
      ) : !data || !meters ? null : (
        <View className="gap-4 pb-8">
          {alerts.length ? (
            <Banner
              icon={TriangleAlert}
              tone="warning"
              title={`${alerts.length} ${alerts.length === 1 ? "limit is" : "limits are"} above ${pct(FREE_TIER_CAPS.alertAtFraction)}`}
              body={`${alerts.map((a) => a.label).join(", ")}. See plan §4: lower per-user limits, promote BYOK, archive old quiz answers.`}
            />
          ) : (
            <Banner icon={RefreshCw} title="All limits under the alert line" body="Nothing to do." />
          )}

          <Card className="gap-4 p-5">
            <Text variant="heading">AI providers today (UTC)</Text>
            {meters.providers.map((m) => (
              <MeterRow key={m.id} m={m} />
            ))}
            {data.providers.filter((p) => p.cooldown_until && Date.parse(p.cooldown_until) > Date.parse(data.generated_at)).map((p) => (
              <Text key={p.provider} variant="caption" tone="warning">
                {p.provider} cooling down until {new Date(p.cooldown_until!).toLocaleTimeString()}
              </Text>
            ))}
          </Card>

          <Card className="gap-4 p-5">
            <Text variant="heading">Supabase free plan</Text>
            {meters.supabase.map((m) => (
              <MeterRow key={m.id} m={m} />
            ))}
            <Text variant="caption" tone="muted">
              {data.total_users.toLocaleString("en-US")} accounts · {data.users_at_upload_limit_today} at today&rsquo;s upload limit
            </Text>
          </Card>

          <Card className="gap-3 p-5">
            <Text variant="heading">Generation, last 24 h</Text>
            <Text variant="body" className="tabular-nums">
              {Object.entries(data.jobs_24h).map(([k, v]) => `${k} ${v}`).join(" · ") || "No jobs"}
            </Text>
            {deferred !== null ? (
              <Text variant="caption" tone={deferred > DEFERRED_RATE_ALERT ? "warning" : "muted"}>
                Queued until tomorrow: {pct(deferred)}
                {deferred > DEFERRED_RATE_ALERT ? ` (above ${pct(DEFERRED_RATE_ALERT)}: promote bring-your-own-key in onboarding)` : ""}
              </Text>
            ) : null}
          </Card>

          <Card className="gap-3 p-5">
            <Text variant="heading">Client errors, last 24 h: {data.errors_24h}</Text>
            {data.recent_errors.length === 0 ? (
              <Text variant="caption" tone="muted">
                None recorded in Supabase{TELEMETRY.sentryDsn ? " (Sentry receives errors first)" : ""}.
              </Text>
            ) : (
              data.recent_errors.map((e, i) => (
                <View key={i} className="gap-0.5 border-t border-hairline pt-2">
                  <Text variant="caption" tone="faint">
                    {new Date(e.at).toLocaleString()}
                  </Text>
                  <Text variant="body" numberOfLines={2}>
                    {e.message}
                  </Text>
                </View>
              ))
            )}
            {Object.keys(data.events_24h).length ? (
              <Text variant="caption" tone="muted">
                Events: {Object.entries(data.events_24h).map(([k, v]) => `${k} ${v}`).join(" · ")}
              </Text>
            ) : null}
          </Card>
          <ReportedDecks />
        </View>
      )}
    </Screen>
  );
}
