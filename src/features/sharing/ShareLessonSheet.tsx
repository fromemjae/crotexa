import { useEffect, useState } from "react";
import { View } from "react-native";

import { SHARING } from "@/config/sharing";
import type { Lesson } from "@/data/types";
import { Button } from "@/ui/Button";
import { Share } from "@/ui/icons";
import { Sheet } from "@/ui/Sheet";
import { Text } from "@/ui/Text";

import { telemetry } from "../shell/telemetry";

import { deckUrl, existingLink, sendLink, shareLesson, stopSharing, type ShareLink } from "./sharing";

/** Share one lesson with classmates: says exactly what others will see before a link exists. */
export function ShareLessonSheet({ open, onClose, lesson }: { open: boolean; onClose: () => void; lesson: Lesson }) {
  return (
    <Sheet open={open} onClose={onClose} title="Share with classmates" description="Anyone with the link who signs in to Cortexa can add a copy to their library.">
      {open ? <ShareForm lesson={lesson} /> : null}
    </Sheet>
  );
}

function ShareForm({ lesson }: { lesson: Lesson }) {
  const [link, setLink] = useState<ShareLink | null | undefined>(undefined);
  const [busy, setBusy] = useState<"share" | "update" | "stop" | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    let live = true;
    existingLink(lesson.id).then(
      (l) => live && setLink(l),
      (e: Error) => {
        if (!live) return;
        setLink(null);
        setNote({ text: e.message, error: true });
      },
    );
    return () => {
      live = false;
    };
  }, [lesson.id]);

  const run = async (kind: "share" | "update" | "stop", fn: () => Promise<string | null>) => {
    setBusy(kind);
    setNote(null);
    try {
      const text = await fn();
      setNote(text ? { text } : null);
    } catch (e) {
      setNote({ text: e instanceof Error ? e.message : "Something went wrong.", error: true });
    } finally {
      setBusy(null);
    }
  };
  const send = async (l: ShareLink) => ((await sendLink(lesson.title, deckUrl(l.id))) === "copied" ? "Link copied." : null);

  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text variant="body">Shared: the title, reviewer, cards and questions, including short quotes from your source.</Text>
        <Text variant="body" tone="muted">
          Not shared: your file or its full text, your scores and reviews, flagged items, your name or email.
        </Text>
      </View>
      {link ? (
        <>
          <Text variant="caption" tone="muted" selectable>
            {deckUrl(link.id)}
          </Text>
          <Button
            label="Update with my changes"
            variant="secondary"
            loading={busy === "update"}
            disabled={busy !== null}
            fullWidth
            onPress={() =>
              void run("update", async () => {
                setLink(await shareLesson(lesson));
                return "Updated. Copies people already added don't change.";
              })
            }
          />
          <Button
            label="Stop sharing"
            variant="danger"
            loading={busy === "stop"}
            disabled={busy !== null}
            fullWidth
            onPress={() =>
              void run("stop", async () => {
                await stopSharing(link.id);
                setLink(null);
                return "The link no longer works. Copies people already added stay with them.";
              })
            }
          />
          {/* Last, where "Create link" was: a double tap must not land on "Stop sharing". */}
          <Button label="Send link" icon={Share} loading={busy === "share"} disabled={busy !== null} fullWidth onPress={() => void run("share", () => send(link))} />
          <Text variant="caption" tone="muted">
            Works until {new Date(link.expiresAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}.
          </Text>
        </>
      ) : (
        <>
          <Button
            label="Create link"
            icon={Share}
            loading={busy === "share" || link === undefined}
            disabled={busy !== null}
            fullWidth
            onPress={() =>
              void run("share", async () => {
                setLink(await shareLesson(lesson));
                void telemetry.track("deck_shared");
                return null;
              })
            }
          />
          <Text variant="caption" tone="muted">
            Share only what you&rsquo;re allowed to. The link works for {SHARING.expiresAfterDays} days, and you can stop it at any time.
          </Text>
        </>
      )}
      <View aria-live="polite">
        {note ? (
          <Text variant="caption" tone={note.error ? "danger" : "muted"}>
            {note.text}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
