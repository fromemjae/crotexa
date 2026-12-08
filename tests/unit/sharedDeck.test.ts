import { describe, expect, it } from "vitest";

import { addDeck, addedLesson, buildDeck, DeckSchema } from "@/data/repos/sharedDeck";
import { seedSampleSubject } from "@/data/seed/sampleSubject";
import { setCurrentUserId } from "@/data/session";

import { freshDb } from "./helpers";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

describe("shared decks", () => {
  it("shares the study material and nothing private", async () => {
    setCurrentUserId(A);
    const db = freshDb();
    await seedSampleSubject(db);
    const lesson = (await db.lessons.toArray())[0]!;
    const [first, ...rest] = await db.flashcards.where("lesson_id").equals(lesson.id).toArray();
    await db.flashcards.update(first!.id, { flagged: true, stability: 12, reps: 9 });
    const deck = await buildDeck(lesson.id, db);
    expect(DeckSchema.safeParse(deck).success).toBe(true);
    expect(deck.cards).toHaveLength(rest.length); // the flagged card stays home
    const text = JSON.stringify(deck);
    const chunk = (await db.source_chunks.toArray())[0]!;
    expect(text).not.toContain(chunk.text);
    for (const secret of [A, lesson.id, first!.id, "stability", "reps", "due_at", "user_id"]) expect(text).not.toContain(secret);
  });

  it("adds a classmate's deck as a fresh lesson, queued for sync, and remembers it", async () => {
    setCurrentUserId(A);
    const from = freshDb();
    await seedSampleSubject(from);
    const lesson = (await from.lessons.toArray())[0]!;
    const deck = await buildDeck(lesson.id, from);
    setCurrentUserId(B);
    const db = freshDb();
    const id = await addDeck("deck-1", lesson.title, deck, { newSubject: "Shared with me", color: "#1F45D6" }, db);
    const cards = await db.flashcards.toArray();
    expect(cards.map((c) => c.front_text).sort()).toEqual(deck.cards.map((c) => c.front).sort());
    expect(cards.every((c) => c.user_id === B && c.lesson_id === id && c.reps === 0 && c.source_chunk_id === null)).toBe(true);
    expect((await db.subjects.toArray())[0]!.title).toBe("Shared with me");
    expect(await db.outbox.count()).toBe(1 + 1 + 1 + deck.cards.length + deck.questions.length);
    expect((await addedLesson("deck-1", db))!.id).toBe(id);
    await db.lessons.delete(id);
    expect(await addedLesson("deck-1", db)).toBeNull(); // deleted: can be added again
  });

  it("refuses a malformed or oversized deck from a stranger", () => {
    const ok = { v: 1, reviewer: null, cards: [{ front: "a", back: "b" }], questions: [] };
    expect(DeckSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ ...ok, v: 2 }, { ...ok, cards: [{ front: "", back: "b" }] }, { ...ok, cards: Array(501).fill(ok.cards[0]) }, { ...ok, questions: [{ type: "essay" }] }, null, "x"]) expect(DeckSchema.safeParse(bad).success).toBe(false);
  });
});
