import { beforeEach, describe, expect, it } from "vitest";

import type { CortexaDB } from "@/data/local/db";
import { createLesson, deleteLesson } from "@/data/repos/lessons";
import { createSubject, deleteSubject, updateSubject } from "@/data/repos/subjects";
import { seedSampleSubject } from "@/data/seed/sampleSubject";
import { setCurrentUserId } from "@/data/session";

import { freshDb } from "./helpers";

let db: CortexaDB;
beforeEach(() => {
  db = freshDb();
  setCurrentUserId(null);
});

describe("local writes + outbox", () => {
  it("queues every write in the same transaction", async () => {
    const s = await createSubject({ title: "  Organic   Chemistry " }, db);
    expect(s.title).toBe("Organic Chemistry");
    expect(s.user_id).toBe("local");
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ table: "subjects", op: "upsert", row_id: s.id });
  });

  it("rejects blank titles", async () => {
    await expect(createSubject({ title: "   " }, db)).rejects.toThrow(/name/);
  });

  it("bumps updated_at monotonically on edit", async () => {
    const s = await createSubject({ title: "Physics" }, db);
    const u = await updateSubject(s.id, { title: "Physics 2" }, db);
    expect(u!.title).toBe("Physics 2");
    expect(Date.parse(u!.updated_at)).toBeGreaterThan(Date.parse(s.updated_at));
  });

  it("cascades deletes locally, drops queued child upserts, and queues one delete", async () => {
    const subject = await seedSampleSubject(db);
    expect(await db.lessons.count()).toBe(2);
    expect(await db.flashcards.count()).toBeGreaterThan(0);
    await deleteSubject(subject.id, db);
    for (const t of ["subjects", "lessons", "sources", "source_chunks", "reviewers", "flashcards", "questions"]) {
      expect(await db.table(t).count(), t).toBe(0);
    }
    const outbox = await db.outbox.toArray();
    expect(outbox).toEqual([expect.objectContaining({ table: "subjects", op: "delete", row_id: subject.id })]);
  });

  it("deleting a lesson keeps its subject", async () => {
    const s = await createSubject({ title: "History" }, db);
    const l = await createLesson(s.id, "Week 1", "basic", db);
    await deleteLesson(l.id, db);
    expect(await db.subjects.get(s.id)).toBeTruthy();
    expect(await db.lessons.count()).toBe(0);
  });

  it("refuses a lesson for a missing subject", async () => {
    await expect(createLesson("nope", "Week 1", "basic", db)).rejects.toThrow(/no longer exists/);
  });
});

describe("sample subject", () => {
  it("cites quotes that appear verbatim in their chunk", async () => {
    await seedSampleSubject(db);
    const chunks = new Map((await db.source_chunks.toArray()).map((c) => [c.id, c.text]));
    const questions = await db.questions.toArray();
    expect(questions.length).toBeGreaterThan(0);
    for (const q of questions) expect(chunks.get(q.source_chunk_id!)).toContain(q.source_quote);
    for (const q of questions.filter((x) => x.question_type !== "identification")) {
      expect(q.options_json).toContain(q.correct_answer);
    }
  });
});
