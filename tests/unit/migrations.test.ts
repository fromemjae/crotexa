import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { SHARING } from "@/config/sharing";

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
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
    grant execute on function auth.jwt() to anon, authenticated;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    grant usage on schema public to anon, authenticated, service_role;
    -- Minimal stand-in for Supabase Storage (buckets, objects, foldername()).
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as
      $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    grant usage on schema storage to authenticated;
    grant select, insert, delete on storage.objects to authenticated;
  `);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await pg.exec(readFileSync(new URL(f, dir), "utf8"));
  }
  await pg.exec(`insert into auth.users (id, email) values ('${A}', 'a@x.test'), ('${B}', 'b@x.test');`);
}, 60_000);

const subject = (id: string, user: string, title = "S", updated = "2026-12-01T00:00:00Z") =>
  `insert into public.subjects (id, user_id, title, updated_at) values ('${id}', '${user}', '${title}', '${updated}')`;

describe("schema", () => {
  it("creates the 18 plan tables plus the helper tables, all with RLS forced", async () => {
    const rows = (
      await pg.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
        `select relname, relrowsecurity, relforcerowsecurity from pg_class
         where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname`,
      )
    ).rows;
    expect(rows.map((r) => r.relname)).toEqual(
      [
        "client_errors", "deck_reports", "events", "flags", "flashcard_reviews", "flashcards", "generation_jobs", "lessons",
        "profiles", "provider_usage", "push_log", "push_subscriptions", "questions", "quiz_answer_archive", "quiz_attempt_answers", "quiz_attempts",
        "relay_rate_limits", "reviewers", "shared_decks", "source_chunks", "sources", "subjects", "sync_tombstones", "user_daily_usage",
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

  it("stores the FSRS learning step on flashcards (0005), default 0, bounded", async () => {
    const s = "10000000-0000-4000-8000-0000000000d1";
    const l = "10000000-0000-4000-8000-0000000000d2";
    const c = "10000000-0000-4000-8000-0000000000d3";
    await as(A, subject(s, A));
    await as(A, `insert into public.lessons (id, user_id, subject_id, title) values ('${l}', '${A}', '${s}', 'L')`);
    await as(A, `insert into public.flashcards (id, user_id, lesson_id, front_text, back_text) values ('${c}', '${A}', '${l}', 'f', 'b')`);
    expect((await pg.query(`select learning_steps from public.flashcards where id='${c}'`)).rows).toEqual([{ learning_steps: 0 }]);
    await as(A, `update public.flashcards set learning_steps = 1, updated_at = now() + interval '1 second' where id='${c}'`);
    expect((await pg.query(`select learning_steps from public.flashcards where id='${c}'`)).rows).toEqual([{ learning_steps: 1 }]);
    await expect(as(A, `update public.flashcards set learning_steps = 99 where id='${c}'`)).rejects.toThrow();
  });

  it("account deletion cascades everything without tripping on tombstones", async () => {
    await pg.exec(`delete from auth.users where id = '${A}'`);
    for (const t of ["subjects", "lessons", "flashcards", "flashcard_reviews", "profiles", "sync_tombstones"]) {
      const col = t === "profiles" ? "id" : "user_id";
      expect((await pg.query(`select count(*)::int as n from public.${t} where ${col}='${A}'`)).rows, t).toEqual([{ n: 0 }]);
    }
  });
});

/** Runs SQL as the relay's service role. */
async function asService<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  await pg.exec("set role service_role;");
  try {
    return (await pg.query<T>(sql, params)).rows;
  } finally {
    await pg.exec("reset role;");
  }
}

describe("AI relay functions", () => {
  const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  beforeAll(async () => {
    await pg.exec(`insert into auth.users (id, email) values ('${C}', 'c@x.test') on conflict do nothing;`);
  });

  it("enforces and refunds the per-user daily quota atomically", async () => {
    const take = async (delta: number) =>
      (await asService<{ ok: boolean }>(`select public.adjust_user_quota($1, 'upload', 2, $2) as ok`, [C, delta]))[0]!.ok;
    expect([await take(1), await take(1), await take(1)]).toEqual([true, true, false]);
    expect(await take(-1)).toBe(true);
    expect(await take(1)).toBe(true);
    expect((await as(C, "select uploads from public.user_daily_usage"))[0]).toEqual({ uploads: 2 });
  });

  it("accumulates provider usage and stores cooldowns", async () => {
    await asService(`select public.record_provider_usage('groq', (now() at time zone 'utc')::date, 1, 100, 50)`);
    await asService(`select public.record_provider_usage('groq', (now() at time zone 'utc')::date, 2, 10, 5)`);
    await asService(`select public.set_provider_cooldown('groq', now() + interval '2 minutes', 2)`);
    const [row] = (await pg.query<Record<string, unknown>>("select requests, input_tokens, output_tokens, cooldown_level from public.provider_usage where provider = 'groq'")).rows;
    expect(row).toMatchObject({ requests: 3, cooldown_level: 2 });
    expect(Number(row!.input_tokens) + Number(row!.output_tokens)).toBe(165);
  });

  it("keeps the relay functions away from students", async () => {
    await expect(as(C, `select public.adjust_user_quota('${C}', 'upload', 999, -100)`)).rejects.toThrow(/permission denied/);
    await expect(as(C, `select public.record_provider_usage('x', current_date, 1, 1, 1)`)).rejects.toThrow(/permission denied/);
  });

  it("limits the originals bucket to the owner's folder", async () => {
    await as(C, `insert into storage.objects (bucket_id, name) values ('originals', '${C}/s1.pdf')`);
    await expect(as(C, `insert into storage.objects (bucket_id, name) values ('originals', '${B}/s2.pdf')`)).rejects.toThrow(/row-level security/);
    expect(await as(B, "select name from storage.objects")).toEqual([]);
    expect((await as(C, "select name from storage.objects")).map((r) => r.name)).toEqual([`${C}/s1.pdf`]);
  });
});

describe("Phase 4 hardening (0006)", () => {
  /** Runs SQL as an authenticated user whose JWT carries app_metadata (like Supabase). */
  async function asWithClaims<T = Record<string, unknown>>(user: string, appMetadata: Record<string, unknown>, sql: string, params: unknown[] = []) {
    const claims = JSON.stringify({ sub: user, role: "authenticated", app_metadata: appMetadata }).replace(/'/g, "''");
    await pg.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); select set_config('request.jwt.claims', '${claims}', false);`);
    try {
      return (await pg.query<T>(sql, params)).rows;
    } finally {
      await pg.exec("reset role; select set_config('request.jwt.claims', '', false);");
    }
  }

  it("counts relay bursts per bucket in a fixed window, service role only", async () => {
    const hit = async () => (await asService<{ ok: boolean }>(`select public.relay_rate_limit('user:x', 60, 3) as ok`))[0]!.ok;
    expect([await hit(), await hit(), await hit(), await hit()]).toEqual([true, true, true, false]);
    expect((await asService<{ ok: boolean }>(`select public.relay_rate_limit('user:y', 60, 3) as ok`))[0]!.ok).toBe(true); // separate bucket
    await expect(as(A, `select public.relay_rate_limit('user:z', 60, 1000)`)).rejects.toThrow(/permission denied/);
    await expect(as(A, "select * from public.relay_rate_limits")).rejects.toThrow(/permission denied/);
  });

  it("accepts 'ocr' as a generation job step", async () => {
    const s = "b0000000-0000-4000-8000-0000000000f1";
    const l = "b0000000-0000-4000-8000-0000000000f2";
    await as(B, subject(s, B));
    await as(B, `insert into public.lessons (id, user_id, subject_id, title) values ('${l}', '${B}', '${s}', 'L')`);
    await pg.query(`insert into public.generation_jobs (user_id, lesson_id, step, status) values ('${B}', '${l}', 'ocr', 'done')`);
    await expect(pg.query(`insert into public.generation_jobs (user_id, lesson_id, step) values ('${B}', '${l}', 'nope')`)).rejects.toThrow(/check constraint/);
  });

  it("shows the admin overview to admins only (role from app_metadata, not user-editable metadata)", async () => {
    expect((await asWithClaims(A, { role: "admin" }, "select public.is_admin() as a"))[0]).toEqual({ a: true });
    expect((await asWithClaims(B, {}, "select public.is_admin() as a"))[0]).toEqual({ a: false });
    await expect(asWithClaims(B, {}, "select public.admin_overview(3)")).rejects.toThrow(/admin only/);
    await expect(as(B, "select public.admin_overview(3)")).rejects.toThrow(/admin only/); // user_metadata can't grant it
    const [row] = await asWithClaims<{ o: Record<string, unknown> }>(A, { role: "admin" }, "select public.admin_overview(3) as o");
    expect(row!.o).toMatchObject({ total_users: expect.any(Number), errors_24h: 0, jobs_24h: { done: 1 } });
    expect(Number(row!.o.database_bytes)).toBeGreaterThan(0);
    expect((row!.o.providers as unknown[]).length).toBeGreaterThan(0);
    await pg.exec("set role anon;");
    try {
      await expect(pg.query("select public.admin_overview(3)")).rejects.toThrow(/permission denied/);
    } finally {
      await pg.exec("reset role;");
    }
  });

  it("RLS sweep: no student can read another student's rows in any table", async () => {
    // Student E owns a row in every user table (written through RLS as E).
    const E = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const id = (n: number) => `e0000000-0000-4000-8000-00000000000${n}`;
    await pg.exec(`insert into auth.users (id, email) values ('${E}', 'e@x.test') on conflict do nothing;`);
    for (const sql of [
      subject(id(1), E),
      `insert into public.lessons (id, user_id, subject_id, title) values ('${id(2)}', '${E}', '${id(1)}', 'L')`,
      `insert into public.sources (id, user_id, lesson_id, source_type) values ('${id(3)}', '${E}', '${id(2)}', 'pdf')`,
      `insert into public.source_chunks (user_id, source_id, chunk_index, text) values ('${E}', '${id(3)}', 0, 'text')`,
      `insert into public.reviewers (user_id, lesson_id) values ('${E}', '${id(2)}')`,
      `insert into public.flashcards (id, user_id, lesson_id, front_text, back_text) values ('${id(4)}', '${E}', '${id(2)}', 'f', 'b')`,
      `insert into public.flashcard_reviews (user_id, flashcard_id, rating) values ('${E}', '${id(4)}', 3)`,
      `insert into public.questions (id, user_id, lesson_id, question_type, prompt, correct_answer) values ('${id(5)}', '${E}', '${id(2)}', 'mcq', 'p', 'a')`,
      `insert into public.quiz_attempts (id, user_id, subject_id, mode) values ('${id(6)}', '${E}', '${id(1)}', 'lesson_instant')`,
      `insert into public.quiz_attempt_answers (user_id, attempt_id, question_id, is_correct) values ('${E}', '${id(6)}', '${id(5)}', true)`,
      `insert into public.flags (user_id, item_type, item_id) values ('${E}', 'question', '${id(5)}')`,
      `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('${E}', 'https://push.example/1', 'k', 'a')`,
      `insert into public.client_errors (user_id, message) values ('${E}', 'boom')`,
      `insert into public.events (user_id, name) values ('${E}', 'quiz_finished')`,
    ])
      await as(E, sql);
    const tables = (
      await pg.query<{ table_name: string }>(
        `select table_name from information_schema.columns where table_schema = 'public' and column_name = 'user_id' order by table_name`,
      )
    ).rows.map((r) => r.table_name);
    expect(tables.length).toBeGreaterThanOrEqual(17);
    let withForeignRows = 0;
    for (const t of tables) {
      const total = Number((await pg.query<{ n: number }>(`select count(*)::int as n from public.${t} where user_id <> '${B}'`)).rows[0]!.n);
      if (total > 0) withForeignRows++;
      try {
        const seen = await as<{ n: number }>(B, `select count(*)::int as n from public.${t} where user_id <> '${B}'`);
        expect({ t, n: seen[0]!.n }).toEqual({ t, n: 0 });
      } catch (e) {
        expect(String(e)).toMatch(/permission denied/); // server-only tables
      }
    }
    expect(withForeignRows).toBeGreaterThanOrEqual(14); // the sweep really had other users' data to hide
  });
});

describe("Phase 5 launch (0007)", () => {
  const P = "f0000000-0000-4000-8000-00000000000a";
  const Q = "f0000000-0000-4000-8000-00000000000b";
  const uid = (n: number) => `f1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  type Claimed = { user_id: string; kind: string; count: number; lesson_id?: string; subscriptions: { endpoint: string }[] };
  const claim = async () => (await asService<{ c: Claimed[] }>("select public.claim_due_pushes(20, 2, 180, 20, 200) as c"))[0]!.c;

  beforeAll(async () => {
    await pg.exec(`insert into auth.users (id, email) values ('${P}', 'p@x.test'), ('${Q}', 'q@x.test');`);
    await as(P, subject(uid(1), P));
    await as(P, `insert into public.lessons (id, user_id, subject_id, title, status) values ('${uid(2)}', '${P}', '${uid(1)}', 'L', 'ready')`);
    for (let i = 0; i < 25; i++) await as(P, `insert into public.flashcards (id, user_id, lesson_id, front_text, back_text) values ('${uid(100 + i)}', '${P}', '${uid(2)}', 'f', 'b')`);
  });

  it("gives one browser to one student and keeps the newest devices", async () => {
    const reg = async (u: string, e: string) => {
      await new Promise((ok) => setTimeout(ok, 5)); // distinct created_at: "newest" must not tie
      await as(u, `select public.register_push('https://fcm.googleapis.com/${e}', 'k', 'a', 2)`);
    };
    await reg(Q, "shared");
    await reg(P, "shared"); // the same phone, now used by P
    expect(await as(Q, "select endpoint from public.push_subscriptions")).toEqual([]);
    await reg(P, "two");
    await reg(P, "three");
    expect((await as(P, "select endpoint from public.push_subscriptions order by endpoint")).map((r) => r.endpoint)).toEqual(["https://fcm.googleapis.com/three", "https://fcm.googleapis.com/two"]);
    await expect(as(P, "select public.register_push('http://plain.test/x', 'k', 'a', 2)")).rejects.toThrow(/push_subscriptions_https/);
  });

  it("claims a due reminder once per local day, counting like the app's queue", async () => {
    expect(await claim()).toEqual([]); // no reminder time set
    // Reminder a minute ago in the student's own zone (skips the first minute after midnight).
    await pg.exec(`update public.profiles set timezone = 'UTC', updated_at = now(),
      daily_reminder_time = greatest(time '00:00', ((now() at time zone 'UTC') - interval '1 minute')::time) where id = '${P}'`);
    const first = await claim();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ user_id: P, kind: "reminder", count: 20 }); // 25 new cards, 20 a day
    expect(first[0]!.subscriptions).toHaveLength(2);
    expect(await claim()).toEqual([]); // already sent today
  });

  it("stays silent when nothing is due, and a bad time zone never breaks the run", async () => {
    await pg.exec(`delete from public.push_log; update public.flashcards set flagged = true, updated_at = now() where user_id = '${P}';`);
    expect(await claim()).toEqual([]);
    await pg.exec(`delete from public.push_log; update public.flashcards set flagged = false, updated_at = now() where user_id = '${P}';`);
    await as(Q, `select public.register_push('https://fcm.googleapis.com/q', 'k', 'a', 5)`);
    await pg.exec(`update public.profiles set timezone = 'Not/AZone', daily_reminder_time = '00:00', updated_at = now() where id = '${Q}'`);
    expect((await claim()).map((c) => c.user_id)).toEqual([P]);
  });

  it("tells a student when a lesson queued yesterday can finish (daytime only)", async () => {
    await pg.exec("delete from public.push_log;");
    // Pick a zone where it is 10:00-11:00 now, so the daytime rule holds whenever this runs.
    const h = Number((await pg.query<{ h: number }>("select extract(hour from now() at time zone 'utc')::int as h")).rows[0]!.h);
    const offset = ((10 - h + 36) % 24) - 12; // -12..+11
    const zone = `Etc/GMT${offset === 0 ? "" : offset > 0 ? `-${offset}` : `+${-offset}`}`; // Etc signs are inverted
    await pg.exec(`update public.profiles set timezone = '${zone}', daily_reminder_time = null, updated_at = now() where id = '${P}'`);
    await pg.query(`insert into public.lessons (id, user_id, subject_id, title, status, updated_at) values ('${uid(3)}', '${P}', '${uid(1)}', 'Queued', 'queued', now() - interval '25 hours')`);
    expect(await claim()).toMatchObject([{ user_id: P, kind: "ai_ready", count: 1, lesson_id: uid(3) }]);
    expect(await claim()).toEqual([]);
  });

  it("keeps the push and archive functions away from students", async () => {
    await expect(as(P, "select public.claim_due_pushes(1, 1, 1, 1, 1)")).rejects.toThrow(/permission denied/);
    await expect(as(P, "select public.delete_push_subscriptions(array[]::uuid[])")).rejects.toThrow(/permission denied/);
    await expect(as(P, "select public.archive_old_answers(180)")).rejects.toThrow(/permission denied/);
    await expect(as(P, "select * from public.push_log")).rejects.toThrow(/permission denied/);
  });

  it("archives old answers into summary rows without telling phones to delete them", async () => {
    await as(P, `insert into public.questions (id, user_id, lesson_id, question_type, prompt, correct_answer) values ('${uid(4)}', '${P}', '${uid(2)}', 'mcq', 'p', 'a')`);
    await as(P, `insert into public.quiz_attempts (id, user_id, subject_id, mode) values ('${uid(5)}', '${P}', '${uid(1)}', 'lesson_instant')`);
    const answer = (n: number, ok: boolean, days: number) => as(P, `insert into public.quiz_attempt_answers (id, user_id, attempt_id, question_id, is_correct, created_at) values ('${uid(n)}', '${P}', '${uid(5)}', '${uid(4)}', ${ok}, now() - interval '${days} days')`);
    await answer(10, true, 400);
    await answer(11, false, 300);
    await answer(12, true, 2);
    const stones = async () => Number((await pg.query<{ n: number }>(`select count(*)::int as n from public.sync_tombstones where user_id = '${P}'`)).rows[0]!.n);
    const before = await stones();
    expect((await asService<{ n: number }>("select public.archive_old_answers(180) as n"))[0]!.n).toBe(2);
    expect(await stones()).toBe(before);
    expect((await as(P, "select answers, correct from public.quiz_answer_archive"))[0]).toEqual({ answers: 2, correct: 1 });
    expect(await as(P, "select id from public.quiz_attempt_answers")).toEqual([{ id: uid(12) }]);
    expect(await as(Q, "select * from public.quiz_answer_archive")).toEqual([]);
    await expect(asService("select public.archive_old_answers(5)")).rejects.toThrow(/refusing/);
  });

  it("clears the deleted marker when a backup restores the row", async () => {
    await as(P, subject(uid(20), P, "Restored"));
    await as(P, `delete from public.subjects where id = '${uid(20)}'`);
    const stone = () => as(P, `select 1 from public.sync_tombstones where row_id = '${uid(20)}'`);
    expect(await stone()).toHaveLength(1);
    await as(P, subject(uid(20), P, "Restored"));
    expect(await stone()).toHaveLength(0);
  });

  it("deletes the whole account, but only after stored files are gone", async () => {
    await as(P, `insert into storage.objects (bucket_id, name) values ('originals', '${P}/s.pdf')`);
    await expect(as(P, "select public.delete_my_account()")).rejects.toThrow(/stored files remain/);
    await as(P, `delete from storage.objects where bucket_id = 'originals' and name = '${P}/s.pdf'`);
    await as(P, "select public.delete_my_account()");
    expect((await pg.query(`select 1 from auth.users where id = '${P}'`)).rows).toHaveLength(0);
    const tables = (await pg.query<{ t: string }>("select table_name as t from information_schema.columns where table_schema = 'public' and column_name = 'user_id'")).rows;
    for (const { t } of tables) expect({ t, rows: (await pg.query(`select 1 from public.${t} where user_id = '${P}'`)).rows.length }).toEqual({ t, rows: 0 });
    expect((await pg.query(`select 1 from auth.users where id = '${Q}'`)).rows).toHaveLength(1); // nobody else
    await pg.exec("set role anon;");
    try {
      await expect(pg.query("select public.delete_my_account()")).rejects.toThrow(/permission denied/);
    } finally {
      await pg.exec("reset role;");
    }
  });
});

describe("Phase 6 links and sharing (0008)", () => {
  const users = [1, 2, 3, 4, 5].map((n) => `d000000${n}-0000-4000-8000-000000000000`);
  const [owner, ...mates] = users as [string, string, string, string, string];
  const lid = (n: number) => `d1000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const share = async (user: string, lesson: string, payload: unknown = { v: 1 }) =>
    (await as<{ d: { id: string; expires_at: string } }>(user, "select public.share_deck($1, 'Deck', $2::jsonb) as d", [lesson, JSON.stringify(payload)]))[0]!.d;
  const open = async (user: string, id: string) => (await as<{ d: { title: string; mine: boolean } | null }>(user, "select public.get_shared_deck($1) as d", [id]))[0]!.d;
  const asAdmin = async (sql: string) => {
    await pg.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${mates[0]}', false); select set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
    try {
      return (await pg.query<{ r: { id: string }[] }>(sql)).rows;
    } finally {
      await pg.exec("reset role; select set_config('request.jwt.claims', '', false);");
    }
  };

  beforeAll(async () => {
    for (const [i, u] of users.entries()) await pg.exec(`insert into auth.users (id, email) values ('${u}', 's${i}@x.test');`);
    await as(owner, subject(lid(0), owner));
    for (let i = 1; i <= SHARING.maxDecksPerUser + 1; i++) await as(owner, `insert into public.lessons (id, user_id, subject_id, title) values ('${lid(i)}', '${owner}', '${lid(0)}', 'L${i}')`);
  });

  it("accepts web and YouTube sources with a real link only", async () => {
    const src = (type: string, url: string) => as(owner, `insert into public.sources (user_id, lesson_id, source_type, source_url) values ('${owner}', '${lid(1)}', '${type}', '${url}')`);
    await src("web", "https://en.wikipedia.org/wiki/Cell");
    await src("youtube", "https://www.youtube.com/watch?v=abcdefghijk");
    await expect(src("web", "javascript:alert(1)")).rejects.toThrow(/check constraint/);
    await expect(src("ftp", "https://x.test")).rejects.toThrow(/check constraint/);
  });

  it("opens a deck by link only, keeps the link on update, and shows strangers nothing else", async () => {
    const a = await share(owner, lid(1));
    expect(await open(mates[0], a.id)).toMatchObject({ title: "Deck", mine: false });
    expect(await open(mates[0], a.id)).not.toHaveProperty("user_id");
    expect(await as(mates[0], "select * from public.shared_decks")).toEqual([]); // can't be listed
    expect((await share(owner, lid(1), { v: 1, cards: [] })).id).toBe(a.id);
    const days = (Date.parse(a.expires_at) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(SHARING.expiresAfterDays);
    await expect(share(mates[0], lid(1))).rejects.toThrow(/foreign key/); // someone else's lesson
    await as(mates[0], `delete from public.shared_decks where id = '${a.id}'`);
    expect(await open(mates[0], a.id)).not.toBeNull(); // only the owner can stop it
    await expect(as(owner, `update public.shared_decks set hidden = false`)).rejects.toThrow(/permission denied/);
  });

  it("enforces the size and count limits shown in src/config/sharing.ts", async () => {
    await expect(share(owner, lid(1), { x: "a".repeat(SHARING.maxPayloadBytes) })).rejects.toThrow(/too large/);
    await share(owner, lid(1), { x: "a".repeat(SHARING.maxPayloadBytes - 20) });
    for (let i = 2; i <= SHARING.maxDecksPerUser; i++) await share(owner, lid(i));
    await expect(share(owner, lid(SHARING.maxDecksPerUser + 1))).rejects.toThrow(/too many/);
    await share(owner, lid(2)); // updating an existing one still works
  });

  it("hides a deck after enough different students report it, until an admin decides", async () => {
    const { id } = await share(owner, lid(3));
    const report = (u: string) => as(u, `select public.report_shared_deck('${id}', 'bad')`);
    for (let i = 0; i < 5; i++) await report(mates[0]); // one student, five taps
    await report(owner); // the owner's own report doesn't count
    await report(mates[1]);
    expect(await open(mates[3], id)).not.toBeNull();
    await report(mates[2]);
    expect(SHARING.hideAfterReports).toBe(3);
    expect(await open(mates[3], id)).toBeNull();
    await share(owner, lid(3)); // sharing it again doesn't bring it back
    expect(await open(mates[3], id)).toBeNull();

    await expect(as(mates[3], "select public.admin_reported_decks()")).rejects.toThrow(/admin only/);
    await expect(as(mates[3], `select public.admin_review_deck('${id}', false)`)).rejects.toThrow(/admin only/);
    expect((await asAdmin("select public.admin_reported_decks() as r"))[0]!.r).toMatchObject([{ id, hidden: true, reports: 3 }]);
    await asAdmin(`select public.admin_review_deck('${id}', false)`);
    expect(await open(mates[3], id)).not.toBeNull();
    await report(mates[3]);
    expect(await open(mates[3], id)).not.toBeNull(); // reviewed: reports no longer hide it
  });

  it("an admin's takedown survives the owner sharing again", async () => {
    const { id } = await share(owner, lid(4));
    await asAdmin(`select public.admin_review_deck('${id}', true)`);
    await share(owner, lid(4), { v: 1, changed: true });
    expect(await open(mates[3], id)).toBeNull();
  });

  it("ends with the link's expiry, the lesson or the account", async () => {
    const [a, b, c] = [await share(owner, lid(5)), await share(owner, lid(6)), await share(owner, lid(7))];
    await pg.exec(`update public.shared_decks set expires_at = now() - interval '1 minute' where id = '${a.id}'`);
    await as(owner, `delete from public.lessons where id = '${lid(6)}'`);
    expect([await open(mates[0], a.id), await open(mates[0], b.id)]).toEqual([null, null]);
    await as(owner, "select public.delete_my_account()");
    expect(await open(mates[0], c.id)).toBeNull();
    await pg.exec("set role anon;");
    try {
      await expect(pg.query(`select public.get_shared_deck('${c.id}')`)).rejects.toThrow(/permission denied/);
    } finally {
      await pg.exec("reset role;");
    }
  });
});

describe("relay table access (0009)", () => {
  it("lets the server role read budgets and log jobs, and nothing more on student data", async () => {
    const id = "c9000000-0000-4000-8000-00000000000";
    const u = `${id}1`;
    await pg.exec(`insert into auth.users (id, email) values ('${u}', 'r@x.test');`);
    await as(u, subject(`${id}2`, u));
    await as(u, `insert into public.lessons (id, user_id, subject_id, title) values ('${id}3', '${u}', '${id}2', 'L')`);
    await asService("select requests, input_tokens, output_tokens, cooldown_until, cooldown_level from public.provider_usage");
    await asService(`insert into public.generation_jobs (user_id, lesson_id, step, status) values ('${u}', '${id}3', 'call1_reviewer', 'done')`);
    await expect(asService("select * from public.flashcards")).rejects.toThrow(/permission denied/);
  });
});
