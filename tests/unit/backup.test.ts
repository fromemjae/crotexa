import { beforeEach, describe, expect, it } from "vitest";

import { exportBackup, importBackup } from "@/data/repos/backup";
import { recordReview, finishAttempt, startAttempt } from "@/data/repos/study";
import { seedSampleSubject } from "@/data/seed/sampleSubject";
import { setCurrentUserId } from "@/data/session";
import { SyncEngine } from "@/data/sync/syncEngine";
import type { CortexaDB } from "@/data/local/db";
import { searchLibrary } from "@/features/search/search";
import { detectInstallEnv } from "@/lib/platform/installEnv";
import { pushMessage } from "@/push/messages";
import { timeLabel } from "@/features/push/time";

import { FakeRemote, freshDb } from "./helpers";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function library(user: string | null): Promise<CortexaDB> {
  setCurrentUserId(user);
  const db = freshDb();
  const subject = await seedSampleSubject(db);
  const card = (await db.flashcards.toArray())[0]!;
  await recordReview(card.id, 3, new Date(), db);
  const q = (await db.questions.toArray())[0]!;
  const attempt = await startAttempt({ subjectId: subject.id, lessonId: q.lesson_id, mode: "lesson_exam", total: 1 }, db);
  await finishAttempt(attempt.id, [{ questionId: q.id, answer: "x", correct: true, timeMs: 900 }], db);
  return db;
}
const counts = async (db: CortexaDB) => Object.fromEntries(await Promise.all(["subjects", "lessons", "sources", "source_chunks", "reviewers", "flashcards", "flashcard_reviews", "questions", "quiz_attempts", "quiz_attempt_answers"].map(async (t) => [t, await db.table(t).count()])));

describe("backup: export and import (plan §8.G)", () => {
  beforeEach(() => setCurrentUserId(null));

  it("restores a full library on a new device for the same account, queued for sync", async () => {
    const db = await library(A);
    const text = JSON.stringify(await exportBackup(db));
    expect(text).not.toMatch(/synced_at|byok|AIza/);
    const other = freshDb();
    const s = await importBackup(text, other);
    expect(await counts(other)).toEqual(await counts(db));
    expect(s.skipped).toBe(0);
    expect((await other.subjects.toArray())[0]!.id).toBe((await db.subjects.toArray())[0]!.id);
    expect(await other.outbox.count()).toBe(s.added);
    expect(await importBackup(text, other)).toMatchObject({ added: 0, updated: 0 }); // twice: no duplicates
  });

  it("gives another account fresh ids with every link intact, and stays repeatable", async () => {
    const text = JSON.stringify(await exportBackup(await library(A)));
    setCurrentUserId(B);
    const db = freshDb();
    await importBackup(text, db);
    const rows = await db.flashcards.toArray();
    expect(rows.every((r) => r.user_id === B && !text.includes(r.id))).toBe(true);
    for (const c of rows) {
      expect(await db.lessons.get(c.lesson_id)).toBeTruthy();
      expect(await db.source_chunks.get(c.source_chunk_id!)).toBeTruthy();
    }
    expect((await importBackup(text, db)).added).toBe(0);
  });

  it("gives friends without accounts different ids for the same shared file", async () => {
    const text = JSON.stringify(await exportBackup(await library(null)));
    const [one, two] = [freshDb(), freshDb()];
    await importBackup(text, one);
    await importBackup(text, two);
    expect((await one.subjects.toArray())[0]!.id).not.toBe((await two.subjects.toArray())[0]!.id);
  });

  it("keeps newer local edits and brings back deleted rows that survive the next sync", async () => {
    const db = await library(A);
    const backup = await exportBackup(db);
    const [l1, l2] = await db.lessons.toArray();
    await db.lessons.update(l1!.id, { title: "Renamed later", updated_at: new Date(Date.now() + 60_000).toISOString() });
    await db.lessons.delete(l2!.id);
    await importBackup(JSON.stringify(backup), db);
    expect((await db.lessons.get(l1!.id))!.title).toBe("Renamed later");
    expect((await db.lessons.get(l2!.id))!.title).toBe(l2!.title);
    const remote = new FakeRemote();
    await new SyncEngine(db, remote).sync();
    expect(await db.lessons.count()).toBe(2);
    expect(remote.table("lessons").size).toBe(2);
  });

  it("skips damaged, orphaned and duplicate rows instead of failing sync later", async () => {
    const b = await exportBackup(await library(A));
    b.tables.flashcards[0]!.front_text = "x".repeat(2001);
    b.tables.questions[0]!.lesson_id = "99999999-9999-4999-8999-999999999999";
    b.tables.reviewers.push({ ...b.tables.reviewers[0]!, id: "88888888-8888-4888-8888-888888888888" });
    b.tables.lessons[0]!.status = "processing";
    (b.tables.subjects[0] as Record<string, unknown>).is_admin = true;
    const db = freshDb();
    const s = await importBackup(JSON.stringify(b), db);
    // the long card and its review, the orphan question and its answer, the second reviewer
    expect(s.skipped).toBe(5);
    expect(await db.lessons.filter((l) => l.status === "processing").count()).toBe(0);
    expect((await db.subjects.toArray())[0]).not.toHaveProperty("is_admin");
  });

  it("refuses other files and newer formats without touching the library", async () => {
    const db = freshDb();
    for (const bad of ["not json", "[]", "null", '{"format":"other"}']) await expect(importBackup(bad, db)).rejects.toThrow("isn't a Cortexa backup");
    await expect(importBackup('{"format":"cortexa-backup","version":99,"tables":{}}', db)).rejects.toThrow("newer version");
    expect(await db.outbox.count()).toBe(0);
  });
});

describe("on-device search (plan §8.A)", () => {
  it("finds every kind of item; all words must match; accents and case are ignored", async () => {
    const db = await library(null);
    const kinds = new Set((await searchLibrary("photosynthesis", db)).map((h) => h.kind));
    expect(kinds).toEqual(new Set(["lesson", "reviewer", "flashcard", "question"]));
    expect((await searchLibrary("BIOLOGY", db)).map((h) => h.kind)).toEqual(["subject"]);
    expect((await searchLibrary("calvín STROMA", db)).some((h) => h.kind === "flashcard")).toBe(true);
    expect(await searchLibrary("calvin zebra", db)).toEqual([]);
    expect(await searchLibrary("a", db)).toEqual([]); // too short
  });
});

describe("install detection (plan §8.H)", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
  it.each([
    [`${iphone} Version/18.5 Mobile/15E148 Safari/604.1`, 5, "ios", null],
    [`${iphone} Mobile/22F76 [FBAN/FBIOS;FBAV/500.0]`, 5, "ios", "Facebook"],
    [`${iphone} Mobile/22F76 [FBAN/MessengerForiOS;FBAV/500.0]`, 5, "ios", "Messenger"],
    [`${iphone} Mobile/22F76 Instagram 380.0`, 5, "ios", "Instagram"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15", 5, "ios", null], // iPad
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15", 0, "desktop", null],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Version/4.0 Chrome/140.0 Mobile Safari/537.36", 5, "android", "this app"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36", 5, "android", null],
  ])("%s (%i touch points)", (userAgent, maxTouchPoints, platform, inApp) => {
    expect(detectInstallEnv({ userAgent, maxTouchPoints })).toMatchObject({ platform, inApp, standalone: false });
  });
});

describe("notification wording", () => {
  it("reads naturally for one and many", () => {
    expect(pushMessage({ kind: "reminder", count: 1 }).title).toBe("1 card to review today");
    expect([timeLabel("20:00:00"), timeLabel("12:00"), timeLabel("07:30"), timeLabel("00:00")]).toEqual(["8 PM", "12 PM", "7:30 AM", "12 AM"]);
  });
});
