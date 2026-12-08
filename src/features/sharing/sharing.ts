import { Platform } from "react-native";

import { SHARING } from "@/config/sharing";
import { supabase } from "@/data/remote/supabase";
import { buildDeck, DeckSchema, type Deck } from "@/data/repos/sharedDeck";
import { syncNow } from "@/data/sync/syncController";
import type { Lesson } from "@/data/types";
import { isOnline } from "@/lib/platform/network";

/** Server side of shared decks. Every error is a sentence for the student. */
export type SharedDeck = { id: string; title: string; deck: Deck; mine: boolean };
export type ShareLink = { id: string; expiresAt: string };

function fail(error: { code?: string; message: string }): never {
  if (error.code === "54000") throw new Error("This lesson is too big to share. Split it, or share a backup file instead.");
  if (error.code === "53400") throw new Error(`You can share up to ${SHARING.maxDecksPerUser} lessons at a time. Stop sharing one first.`);
  if (error.code === "23503") throw new Error("This lesson hasn't finished syncing. Wait a moment and try again.");
  throw new Error(isOnline() ? "Sharing isn't available right now. Try again later." : "You're offline. Connect and try again.");
}

const client = () => supabase ?? fail({ message: "no backend" });

export const deckUrl = (id: string) => `${window.location.origin}${(process.env.EXPO_BASE_URL ?? "").replace(/\/$/, "")}/shared/${id}`;

/** Creates the link, or updates what it shows. The same lesson always keeps the same link. */
export async function shareLesson(lesson: Lesson): Promise<ShareLink> {
  const deck = await buildDeck(lesson.id);
  if (!deck.reviewer && !deck.cards.length && !deck.questions.length) throw new Error("There's nothing to share in this lesson yet.");
  if (new TextEncoder().encode(JSON.stringify(deck)).length > SHARING.maxPayloadBytes) fail({ code: "54000", message: "" });
  await syncNow(); // the server links the deck to the lesson, so it has to know it
  const { data, error } = await client().rpc("share_deck", { p_lesson_id: lesson.id, p_title: lesson.title, p_payload: deck });
  if (error) fail(error);
  const d = data as { id: string; expires_at: string };
  return { id: d.id, expiresAt: d.expires_at };
}

export async function existingLink(lessonId: string): Promise<ShareLink | null> {
  const { data, error } = await client().from("shared_decks").select("id, expires_at").eq("lesson_id", lessonId).gt("expires_at", new Date().toISOString()).limit(1);
  if (error) fail(error);
  const d = (data as { id: string; expires_at: string }[])[0];
  return d ? { id: d.id, expiresAt: d.expires_at } : null;
}

export async function stopSharing(id: string): Promise<void> {
  const { error } = await client().from("shared_decks").delete().eq("id", id);
  if (error) fail(error);
}

/** null = the link is wrong, expired, stopped or hidden. */
export async function openSharedDeck(id: string): Promise<SharedDeck | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const { data, error } = await client().rpc("get_shared_deck", { p_id: id });
  if (error) fail(error);
  const d = data as { id: string; title: string; payload: unknown; mine: boolean } | null;
  const deck = DeckSchema.safeParse(d?.payload);
  return d && deck.success ? { id: d.id, title: d.title, deck: deck.data, mine: d.mine } : null;
}

export async function reportDeck(id: string, reason: string): Promise<void> {
  const { error } = await client().rpc("report_shared_deck", { p_id: id, p_reason: reason });
  if (error) fail(error);
}

/** The phone's share sheet, else the clipboard. Returns what happened. */
export async function sendLink(title: string, url: string): Promise<"shared" | "copied" | "cancelled"> {
  if (Platform.OS === "web" && window.matchMedia("(pointer: coarse)").matches && navigator.share) {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
