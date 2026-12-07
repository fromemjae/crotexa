import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real supabase/migrations against PGlite (Postgres in WASM) with a minimal stand-in
 * for Supabase's `auth` schema and roles, then checks RLS, ownership FKs and sync triggers.
 */
const dir = new URL("../../supabase/migrations/", import.meta.url);
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

let pg: PGlite;

/** Runs SQL as `authenticated` with auth.uid() = user, like a PostgREST request. */
async function as<T = Record<string, unknown>>(user: string, sql: string, params: unknown[] = []) {
  await pg.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return (await pg.query<T>(sql, params)).rows;
  } finally {
    await pg.exec("reset role;");
  }
}

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated;
  `);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(f, dir), "utf8"));
  }
  await pg.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.test'), ('${B}', 'b@x.test');`);
}, 60_000);

const subject = (id: string, user: string, title = "S", updated = "2026-12-01T00:00:00Z") =>
  `insert into public.subjects (id, user_id, title, updated_at) values ('${id}', '${user}', '${title}', '${updated}')`;

describe("schema", () => {
  it("creates the 18 plan tables plus sync_tombstones, all with RLS forced", async () => {
    const rows = (
      await pg.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `select relname, relrowsecurity, relforcerowsecurity from pg_class
         where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
      )
    ).rows;
    expect(rows.map((r) => r.relname)).toEqual(
      [
        "client_errors", "events", "flags", "flashcard_reviews", "flashcards", "generation_jobs", "lessons",
        "profiles", "provider_usage", "push_subscriptions", "questions", "quiz_attempt_answers", "quiz_attempts",
        "reviewers", "source_chunks", "sources", "subjects", "sync_tombstones", "user_daily_usage",
      ].sort(),
    );
    expect(rows.every((r) => r.relrowsecurity && r.relforcerowsecurity)).toBe(true);
  });

  it("creates a profile at signup", async () => {
    const p = await as(A, "select display_name from public.profiles");
    expect(p).toEqual([{ display_name: "a" }]);
  });
});

describe("row-level security", () => {
  it("isolates users from each other", async () => {
    await as(A, subject("10000000-0000-4000-8000-000000000001", A, "Alpha"));
    await as(B, subject("20000000-0000-4000-8000-000000000001", B, "Bravo"));
    expect((await as(A, "select title from public.subjects")).map((r) => r.title)).toEqual(["Alpha"]);
    expect((await as(B, "select title from public.subjects")).map((r) => r.title)).toEqual(["Bravo"]);
    // B cannot change or delete A's row (silently 0 rows), nor insert as A
    await as(B, "update public.subjects set title = 'hacked' where id = '10000000-0000-4000-8000-000000000001'");
    await as(B, "delete from public.subjects where id = '10000000-0000-4000-8000-000000000001'");
    expect((await pg.query("select title from public.subjects where id = '10000000-0000-4000-8000-000000000001'")).rows).toEqual([{ title: "Alpha" }]);
    await expect(as(B, subject("20000000-0000-4000-8000-000000000002", A))).rejects.toThrow(/row-level security/);
  });

  it("blocks attaching a lesson to another user's subject (composite FK)", async () => {
    await expect(
      as(B, `insert into public.lessons (user_id, subject_id, title) values ('${B}', '10000000-0000-4000-8000-000000000001', 'x')`),
    ).rejects.toThrow(/foreign key/);
  });

  it("gives anon nothing but keepalive()", async () => {
    await pg.exec("set role anon;");
    try {
      await expect(pg.query("select * from public.subjects")).rejects.toThrow(/permission denied/);
      expect((await pg.query("select public.keepalive() as t")).rows).toHaveLength(1);
    } finally {
      await pg.exec("reset role;");
    }
  });

  it("keeps provider_usage server-only", async () => {
    await expect(as(A, "select * from public.provider_usage")).rejects.toThrow(/permission denied/);
  });
});

describe("sync triggers", () => {
  const id = "10000000-0000-4000-8000-0000000000aa";

  it("last-write-wins: drops a stale update, applies a newer one, stamps synced_at", async () => {
    await as(A, subject(id, A, "v-new", "2026-12-05T00:00:00Z"));
    const before = (await pg.query<{ synced_at: Date }>(`select synced_at from public.subjects where id='${id}'`)).rows[0]!;
    await as(A, `update public.subjects set title='stale', updated_at='2026-12-01T00:00:00Z' where id='${id}'`);
    expect((await pg.query(`select title from public.subjects where id='${id}'`)).rows).toEqual([{ title: "v-new" }]);
    await as(A, `update public.subjects set title='newer', updated_at='2026-12-06T00:00:00Z' where id='${id}'`);
    const after = (await pg.query<{ title: string; synced_at: Date }>(`select title, synced_at from public.subjects where id='${id}'`)).rows[0]!;
    expect(after.title).toBe("newer");
    expect(after.synced_at.getTime()).toBeGreaterThan(before.synced_at.getTime());
  });

  it("upsert from an outbox retry respects LWW too", async () => {
    await as(
      A,
      `insert into public.subjects (id, user_id, title, updated_at) values ('${id}', '${A}', 'old retry', '2026-01-01T00:00:00Z')
       on conflict (id) do update set title = excluded.title, updated_at = excluded.updated_at`,
    );
    expect((await pg.query(`select title from public.subjects where id='${id}'`)).rows).toEqual([{ title: "newer" }]);
  });

  it("records tombstones for cascaded deletes", async () => {
    const lesson = "10000000-0000-4000-8000-0000000000bb";
    await as(A, `insert into public.lessons (id, user_id, subject_id, title) values ('${lesson}', '${A}', '${id}', 'L')`);
    await as(A, `delete from public.subjects where id='${id}'`);
    const stones = await as<{ table_name: string; row_id: string }>(A, "select table_name, row_id from public.sync_tombstones order by id");
    expect(stones).toEqual(
      expect.arrayContaining([
        { table_name: "subjects", row_id: id },
        { table_name: "lessons", row_id: lesson },
      ]),
    );
  });

  it("append-only review logs ignore edits", async () => {
    const s = "10000000-0000-4000-8000-0000000000c1";
    const l = "10000000-0000-4000-8000-0000000000c2";
    const c = "10000000-0000-4000-8000-0000000000c3";
    const r = "10000000-0000-4000-8000-0000000000c4";
    await as(A, subject(s, A));
    await as(A, `insert into public.lessons (id, user_id, subject_id, title) values ('${l}', '${A}', '${s}', 'L')`);
    await as(A, `insert into public.flashcards (id, user_id, lesson_id, front_text, back_text) values ('${c}', '${A}', '${l}', 'f', 'b')`);
    await as(A, `insert into public.flashcard_reviews (id, user_id, flashcard_id, rating) values ('${r}', '${A}', '${c}', 3)`);
    await as(A, `insert into public.flashcard_reviews (id, user_id, flashcard_id, rating) values ('${r}', '${A}', '${c}', 1) on conflict (id) do nothing`);
    expect((await pg.query(`select rating from public.flashcard_reviews where id='${r}'`)).rows).toEqual([{ rating: 3 }]);
  });

  it("account deletion cascades everything without tripping on tombstones", async () => {
    await pg.exec(`delete from auth.users where id = '${A}'`);
    for (const t of ["subjects", "lessons", "flashcards", "flashcard_reviews", "profiles", "sync_tombstones"]) {
      const col = t === "profiles" ? "id" : "user_id";
      expect((await pg.query(`select count(*)::int as n from public.${t} where ${col}='${A}'`)).rows, t).toEqual([{ n: 0 }]);
    }
  });
});
