import { beforeEach, describe, expect, it } from "vitest";

import type { CortexaDB } from "@/data/local/db";
import { claimLocalData, wipeLocalData } from "@/data/repos/account";
import { createLesson } from "@/data/repos/lessons";
import { nameOf, updateProfile } from "@/data/repos/profile";
import { createSubject, deleteSubject, updateSubject } from "@/data/repos/subjects";
import { seedSampleSubjectIfEmpty } from "@/data/seed/sampleSubject";
import { setCurrentUserId } from "@/data/session";
import { RemoteUnavailableError } from "@/data/sync/remote";
import { isNewer, SyncEngine } from "@/data/sync/syncEngine";

import { FakeRemote, freshDb } from "./helpers";

const USER = "11111111-1111-4111-8111-111111111111";
let db: CortexaDB;
let remote: FakeRemote;
let engine: SyncEngine;

beforeEach(() => {
  db = freshDb();
  remote = new FakeRemote();
  engine = new SyncEngine(db, remote);
  setCurrentUserId(USER);
});

describe("sync", () => {
  it("uploads changes made while a run was already past its push", async () => {
    const pull = remote.pull.bind(remote);
    let late: ReturnType<SyncEngine["sync"]> | undefined;
    remote.pull = async (...args) => {
      if (!late) {
        await createSubject({ title: "Made mid-run" }, db);
        late = engine.sync(); // what reconnecting or signing out does
      }
      return pull(...args);
    };
    await engine.sync();
    await late;
    expect(await db.outbox.count()).toBe(0);
    expect(remote.table("subjects").size).toBe(1);
  });

  it("a sync asked for during a failing run gets its own try", async () => {
    await createSubject({ title: "Offline" }, db);
    remote.failNext = new RemoteUnavailableError("Failed to fetch");
    const first = engine.sync();
    await Promise.all([first, engine.sync()]);
    expect(remote.table("subjects").size).toBe(1);
  });
});

describe("profile", () => {
  it("saves a chosen name, queues it for sync, and falls back to the email", async () => {
    await updateProfile(USER, { display_name: "Maya" }, db);
    await updateProfile(USER, { display_name: "Maya S." }, db);
    const row = await db.profiles.get(USER);
    expect(nameOf(row, "m@school.edu")).toBe("Maya S.");
    expect(nameOf({ display_name: " " }, "m@school.edu")).toBe("m");
    expect(nameOf(null, null)).toBe("Student");
    await engine.sync();
    expect(remote.table("profiles").get(USER)!.display_name).toBe("Maya S.");
  });
});

describe("push", () => {
  it("uploads parents before children and clears the outbox", async () => {
    const s = await createSubject({ title: "Biology" }, db);
    await createLesson(s.id, "Cells", "basic", db);
    await engine.push();
    const order = remote.calls.filter((c) => c.op === "upsert").map((c) => c.table);
    expect(order.indexOf("subjects")).toBeLessThan(order.indexOf("lessons"));
    expect(await db.outbox.count()).toBe(0);
    expect(remote.table("lessons").size).toBe(1);
    expect(remote.table("subjects").get(s.id)).not.toHaveProperty("synced_at", undefined);
  });

  it("coalesces many edits of one row into one upsert with the latest value", async () => {
    const s = await createSubject({ title: "v1" }, db);
    await updateSubject(s.id, { title: "v2" }, db);
    await updateSubject(s.id, { title: "v3" }, db);
    await engine.push();
    expect(remote.calls).toEqual([{ op: "upsert", table: "subjects", count: 1, ignoreDuplicates: false }]);
    expect(remote.table("subjects").get(s.id)!.title).toBe("v3");
  });

  it("keeps the outbox and counts attempts when the backend is down", async () => {
    await createSubject({ title: "Offline" }, db);
    remote.failNext = new RemoteUnavailableError("Failed to fetch");
    await expect(engine.sync()).rejects.toBeInstanceOf(RemoteUnavailableError);
    const [entry] = await db.outbox.toArray();
    expect(entry).toMatchObject({ attempts: 1, last_error: "Failed to fetch" });
    await engine.sync(); // reconnects
    expect(await db.outbox.count()).toBe(0);
  });

  it("pushes deletes after the server knows the row", async () => {
    const s = await createSubject({ title: "Temp" }, db);
    await engine.sync();
    await deleteSubject(s.id, db);
    await engine.sync();
    expect(remote.table("subjects").has(s.id)).toBe(false);
  });

  it("strips server-owned fields before upload", async () => {
    const s = await createSubject({ title: "Clean" }, db);
    await db.subjects.update(s.id, { synced_at: "2020-01-01T00:00:00Z" });
    const seen: Record<string, unknown>[] = [];
    const orig = remote.upsert.bind(remote);
    remote.upsert = async (t, rows, o) => {
      seen.push(...rows);
      return orig(t, rows, o);
    };
    await engine.push();
    expect(seen[0]).not.toHaveProperty("synced_at");
  });
});

describe("pull (last-write-wins)", () => {
  it("brings in rows created on another device", async () => {
    remote.serverWrite("subjects", {
      id: "s-remote", user_id: USER, title: "From laptop", color_hex: "#1F45D6", icon: null,
      created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00+00:00",
    });
    const r = await engine.sync();
    expect(r.pulled).toBe(1);
    expect((await db.subjects.get("s-remote"))!.title).toBe("From laptop");
  });

  it("keeps a newer local edit over an older server row", async () => {
    const s = await createSubject({ title: "Mine (newer)" }, db);
    remote.serverWrite("subjects", { ...s, title: "Theirs (older)", updated_at: "2000-01-01T00:00:00+00:00" });
    await engine.pull();
    expect((await db.subjects.get(s.id))!.title).toBe("Mine (newer)");
    expect(await db.outbox.count()).toBe(1); // still queued to win on the server
  });

  it("takes a newer server row and drops the stale queued edit", async () => {
    const s = await createSubject({ title: "Mine (older)" }, db);
    remote.serverWrite("subjects", { ...s, title: "Theirs (newer)", updated_at: "2099-01-01T00:00:00+00:00" });
    await engine.pull();
    expect((await db.subjects.get(s.id))!.title).toBe("Theirs (newer)");
    expect(await db.outbox.count()).toBe(0);
  });

  it("applies tombstones, cascading locally", async () => {
    const s = await createSubject({ title: "Gone soon" }, db);
    await createLesson(s.id, "L1", "basic", db);
    await engine.sync();
    remote.serverDelete("subjects", s.id);
    const r = await engine.sync();
    expect(r.deleted).toBe(1);
    expect(await db.subjects.count()).toBe(0);
    expect(await db.lessons.count()).toBe(0);
  });

  it("pages through more rows than one page", async () => {
    for (let i = 0; i < 1200; i++) {
      remote.serverWrite("subjects", {
        id: `s-${String(i).padStart(5, "0")}`, user_id: USER, title: `S${i}`, color_hex: "#1F45D6", icon: null,
        created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00+00:00",
      });
    }
    await engine.pull();
    expect(await db.subjects.count()).toBe(1200);
  });

  it("compares Postgres and JS timestamp formats as instants", () => {
    expect(isNewer("2026-12-07T10:00:00.500Z", "2026-12-07T10:00:00.4+00:00")).toBe(true);
    expect(isNewer("2026-12-07T10:00:00Z", "2026-12-07T18:00:00+08:00")).toBe(false);
  });
});

describe("accounts", () => {
  it("claims rows made before sign-in and queues them for upload", async () => {
    setCurrentUserId(null);
    const s = await createSubject({ title: "Before login" }, db);
    expect(s.user_id).toBe("local");
    expect(await claimLocalData(USER, db)).toBe(1);
    expect((await db.subjects.get(s.id))!.user_id).toBe(USER);
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.payload).toMatchObject({ user_id: USER });
  });

  it("seeds the sample once, never over an existing library, and wipes on sign-out", async () => {
    expect(await seedSampleSubjectIfEmpty(db)).toBe(true);
    expect(await seedSampleSubjectIfEmpty(db)).toBe(false);
    expect(await db.subjects.count()).toBe(1);
    await wipeLocalData(db);
    expect(await db.subjects.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });
});
