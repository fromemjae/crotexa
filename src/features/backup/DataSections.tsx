import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { View } from "react-native";

import { BACKUP } from "@/config/app";
import { BackupError, exportBackup, importBackup } from "@/data/repos/backup";
import { useAuth } from "@/features/auth/AuthProvider";
import { saveTextFile } from "@/lib/platform/files";
import { Banner } from "@/ui/Banner";
import { Button } from "@/ui/Button";
import { CircleCheck, Download, Trash2, TriangleAlert, Upload } from "@/ui/icons";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";
import { TextField } from "@/ui/TextField";

type Result = { ok: boolean; title: string; body?: string };
const n = (count: number, one: string) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;

/** Export everything as JSON; restore from that file (plan §8.G). */
export function BackupSection() {
  const [busy, setBusy] = useState<"export" | "import" | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const run = async (kind: "export" | "import", fn: () => Promise<Result | null>) => {
    setBusy(kind);
    setResult(null);
    try {
      setResult(await fn());
    } catch (e) {
      setResult({ ok: false, title: kind === "export" ? "Couldn't export" : "Couldn't import", body: e instanceof BackupError ? e.message : "Something went wrong. Nothing was changed." });
    } finally {
      setBusy(null);
    }
  };

  const doExport = () =>
    run("export", async () => {
      const saved = await saveTextFile(`cortexa-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportBackup()), "application/json");
      return saved ? { ok: true, title: "Backup made", body: "Keep the file somewhere safe. Your AI key is not in it." } : null;
    });

  const doImport = () =>
    run("import", async () => {
      const res = await DocumentPicker.getDocumentAsync({ type: ["application/json", ".json"], multiple: false, copyToCacheDirectory: false });
      const asset = res.canceled ? null : res.assets[0];
      if (!asset) return null;
      if ((asset.size ?? 0) > BACKUP.maxBytes) throw new BackupError("This file is too big to be a Cortexa backup.");
      const blob: Blob = asset.file ?? (await fetch(asset.uri).then((r) => r.blob()));
      const s = await importBackup(await blob.text());
      if (s.added + s.updated === 0) return { ok: true, title: "Already up to date", body: "Everything in this backup is in your library." };
      return {
        ok: true,
        title: "Backup imported",
        body: `${n(s.added, "item")} added (${n(s.subjects, "subject")}), ${n(s.updated, "item")} updated.${s.skipped ? ` ${n(s.skipped, "damaged or duplicate item")} skipped.` : ""}`,
      };
    });

  return (
    <View className="gap-4">
      <Text variant="body" tone="muted">
        One file with all your subjects, reviewers, cards, questions and history. Importing adds to your library; newer edits win.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button label="Export everything" icon={Download} variant="secondary" loading={busy === "export"} disabled={busy !== null} onPress={() => void doExport()} />
        <Button label="Import backup" icon={Upload} variant="secondary" loading={busy === "import"} disabled={busy !== null} onPress={() => void doImport()} />
      </View>
      {result ? <Banner icon={result.ok ? CircleCheck : TriangleAlert} tone={result.ok ? "neutral" : "danger"} title={result.title} body={result.body} /> : null}
    </View>
  );
}

const WORD = "DELETE";

/** Delete the account, or just this device's library when there is no account. */
export function DeleteSection() {
  const { state, deleteEverything } = useAuth();
  const signedIn = state === "signed-in";
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = signedIn ? "Delete my account" : "Delete everything here";

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await deleteEverything();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
      setTyped("");
    }
  };

  return (
    <>
      <Text variant="body" tone="muted">
        {signedIn ? "Removes your account, every lesson and card, and any stored files, on all devices." : "Removes every lesson, card and answer from this device."}
      </Text>
      <Button label={label} icon={Trash2} variant="danger" onPress={() => setOpen(true)} />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={signedIn ? "Delete your account?" : "Delete everything on this device?"}
        description="This can't be undone. Export a backup first if you might want your reviewers later."
      >
        <TextField label={`Type ${WORD} to confirm`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={error} />
        <View className="gap-2">
          <Button label={label} variant="danger" fullWidth loading={busy} disabled={typed.trim().toUpperCase() !== WORD} onPress={() => void confirm()} />
          <Button label="Cancel" variant="secondary" fullWidth onPress={() => setOpen(false)} />
        </View>
      </Sheet>
    </>
  );
}
