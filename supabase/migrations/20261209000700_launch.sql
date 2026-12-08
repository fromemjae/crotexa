-- =============================================================================
-- Phase 5: push, polish and launch (plan §4, §8.D, §8.G, §13)
--   * register_push / claim_due_pushes / delete_push_subscriptions – web push. The sender
--     (Cloudflare Worker cron) claims who to notify; push_log makes each push once-only.
--   * delete_my_account – erases the account and everything that belongs to it.
--   * quiz_answer_archive + archive_old_answers – when the database nears its free cap, old
--     answers become one summary row per question. Phones keep their own copies.
--   * clear_tombstone – restoring a backup may re-create a deleted row: the old "deleted"
--     marker must go, or other devices would delete it again.
-- All numbers (batch sizes, windows, ages) are parameters: they live in src/config/push.ts and
-- ops/free-tier-caps.json.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Web push
-- ---------------------------------------------------------------------------
alter table public.push_subscriptions
  add constraint push_subscriptions_https check (endpoint like 'https://%');

create table public.push_log (
  user_id  uuid not null references auth.users (id) on delete cascade,
  kind     text not null check (kind in ('reminder', 'ai_ready')),
  sent_on  date not null,
  primary key (user_id, kind, sent_on)
);
alter table public.push_log enable row level security;
alter table public.push_log force row level security;
revoke all on public.push_log from public, anon, authenticated;

-- An unknown time zone (the column is free text) must not break the run for everyone.
create or replace function public.safe_timezone(p_tz text)
returns text
language plpgsql
stable
set search_path = ''
as $$
begin
  perform now() at time zone p_tz;
  return coalesce(p_tz, 'Asia/Manila');
exception when others then
  return 'Asia/Manila';
end;
$$;

-- Saves this browser's subscription for the caller. One browser belongs to one student: if the
-- same endpoint was registered by someone who used this device before, that row goes.
create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text, p_max_devices integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id <> v_user;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (v_user, p_endpoint, p_p256dh, p_auth)
  on conflict (user_id, endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
  delete from public.push_subscriptions where id in (
    select id from public.push_subscriptions where user_id = v_user
    order by created_at desc offset greatest(1, p_max_devices));
end;
$$;

-- Who to notify now. Each returned push is recorded in push_log first, so two overlapping runs
-- (or a retry) never send it twice. Returns at most p_max_users pushes.
--   reminder: the student's reminder time has passed (by less than p_window_minutes) in their
--             own time zone and cards are due today, counted like src/study/queue.ts.
--   ai_ready: a lesson has waited since before the last UTC midnight, when free AI quotas reset
--             ("ready tomorrow morning"); sent between 8:00 and 21:00 local, once per 3 days.
create or replace function public.claim_due_pushes(
  p_max_users integer, p_max_devices integer, p_window_minutes integer, p_new_per_day integer, p_max_reviews integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_out jsonb := '[]'::jsonb;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_due integer;
  v_fresh integer;
  v_introduced integer;
  v_utc_midnight timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  delete from public.push_log where sent_on < current_date - 30;

  for r in
    select c.* from (
      select p.id as user_id, z.tz, (now() at time zone z.tz) as local_now, p.daily_reminder_time
      from public.profiles p
      cross join lateral (select public.safe_timezone(p.timezone) as tz) z
      where exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
        and p.daily_reminder_time is not null
    ) c
    where c.local_now >= c.local_now::date + c.daily_reminder_time
      and c.local_now < c.local_now::date + c.daily_reminder_time + make_interval(mins => p_window_minutes)
      and not exists (
        select 1 from public.push_log l
        where l.user_id = c.user_id and l.kind = 'reminder' and l.sent_on = c.local_now::date)
    order by c.local_now::date + c.daily_reminder_time
    limit p_max_users
  loop
    insert into public.push_log (user_id, kind, sent_on) values (r.user_id, 'reminder', r.local_now::date)
    on conflict do nothing;
    continue when not found;

    v_day_start := r.local_now::date::timestamp at time zone r.tz;
    v_day_end := (r.local_now::date + 1)::timestamp at time zone r.tz;
    select count(*) filter (where fsrs_state in (1, 3) and due_at < v_day_end)
             + least(p_max_reviews, count(*) filter (where fsrs_state = 2 and due_at < v_day_end)),
           count(*) filter (where fsrs_state = 0)
      into v_due, v_fresh
      from public.flashcards where user_id = r.user_id and not flagged;
    select count(*) into v_introduced from (
      select flashcard_id from public.flashcard_reviews where user_id = r.user_id
      group by flashcard_id having min(reviewed_at) >= v_day_start) f;
    v_due := v_due + least(v_fresh, greatest(0, p_new_per_day - v_introduced));
    continue when v_due = 0; -- nothing to review: no notification today

    v_out := v_out || jsonb_build_object('user_id', r.user_id, 'kind', 'reminder', 'count', v_due);
  end loop;

  for r in
    select c.user_id, c.local_now, c.lesson_id, c.waiting from (
      select p.id as user_id, (now() at time zone z.tz) as local_now, q.lesson_id, q.waiting
      from public.profiles p
      cross join lateral (select public.safe_timezone(p.timezone) as tz) z
      join (
        select l.user_id, (array_agg(l.id order by l.updated_at))[1] as lesson_id, count(*)::integer as waiting
        from public.lessons l
        where l.status = 'queued' and l.updated_at < v_utc_midnight and l.updated_at > now() - interval '3 days'
        group by l.user_id
      ) q on q.user_id = p.id
      where exists (select 1 from public.push_subscriptions s where s.user_id = p.id)
    ) c
    where extract(hour from c.local_now) between 8 and 20
      and not exists (
        select 1 from public.push_log g
        where g.user_id = c.user_id and g.kind = 'ai_ready' and g.sent_on > c.local_now::date - 3)
    limit greatest(0, p_max_users - jsonb_array_length(v_out))
  loop
    insert into public.push_log (user_id, kind, sent_on) values (r.user_id, 'ai_ready', r.local_now::date)
    on conflict do nothing;
    continue when not found;
    v_out := v_out || jsonb_build_object('user_id', r.user_id, 'kind', 'ai_ready', 'count', r.waiting, 'lesson_id', r.lesson_id);
  end loop;

  return coalesce((
    select jsonb_agg(e.item || jsonb_build_object('subscriptions', (
      select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)), '[]'::jsonb)
      from (select * from public.push_subscriptions x where x.user_id = (e.item ->> 'user_id')::uuid
            order by x.created_at desc limit p_max_devices) s)))
    from jsonb_array_elements(v_out) as e(item)), '[]'::jsonb);
end;
$$;

-- Subscriptions the push service reported as gone (404 / 410).
create or replace function public.delete_push_subscriptions(p_ids uuid[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_subscriptions where id = any (p_ids);
$$;

-- ---------------------------------------------------------------------------
-- Account deletion (plan §8.G, RA 10173 right to erasure)
-- ---------------------------------------------------------------------------
-- Every table references auth.users with ON DELETE CASCADE, so removing the user removes all of
-- it. Kept originals must go through the Storage API first (the app does that): deleting only
-- their database rows would leave the files behind.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from storage.objects
             where bucket_id = 'originals' and (storage.foldername(name))[1] = v_user::text) then
    raise exception 'stored files remain' using errcode = '55000';
  end if;
  delete from public.relay_rate_limits where bucket = 'user:' || v_user::text;
  delete from auth.users where id = v_user;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tombstones: cleared on re-creation, skipped while archiving
-- ---------------------------------------------------------------------------
create index on public.sync_tombstones (row_id);

create or replace function public.clear_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.sync_tombstones
   where row_id = new.id and user_id = new.user_id and table_name = tg_table_name;
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'subjects', 'lessons', 'sources', 'source_chunks', 'reviewers', 'flashcards', 'flashcard_reviews',
    'questions', 'quiz_attempts', 'quiz_attempt_answers', 'flags'
  ] loop
    execute format(
      'create trigger %I after insert on public.%I for each row execute function public.clear_tombstone()',
      t || '_clear_tombstone', t);
  end loop;
end;
$$;

create or replace function public.record_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- archive_old_answers() frees server space only: devices must keep their copies.
  if coalesce(current_setting('cortexa.archiving', true), '') = 'on' then
    return old;
  end if;
  -- Skip when the whole account is being deleted (the auth.users row is already gone),
  -- otherwise the tombstone's own FK would abort account deletion.
  if exists (select 1 from auth.users where id = old.user_id) then
    insert into public.sync_tombstones (user_id, table_name, row_id)
    values (old.user_id, tg_table_name, old.id);
  end if;
  return old;
end;
$$;

-- ---------------------------------------------------------------------------
-- Archive old quiz answers (plan §4 "Database near free-tier cap")
-- ---------------------------------------------------------------------------
create table public.quiz_answer_archive (
  user_id           uuid not null references auth.users (id) on delete cascade,
  question_id       uuid not null,
  answers           integer not null,
  correct           integer not null,
  last_answered_at  timestamptz not null,
  primary key (user_id, question_id),
  foreign key (question_id, user_id) references public.questions (id, user_id) on delete cascade
);
alter table public.quiz_answer_archive enable row level security;
alter table public.quiz_answer_archive force row level security;
revoke all on public.quiz_answer_archive from public, anon, authenticated;
grant select on public.quiz_answer_archive to authenticated;
create policy quiz_answer_archive_select on public.quiz_answer_archive for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.archive_old_answers(p_older_than_days integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if p_older_than_days < 30 then
    raise exception 'refusing to archive answers newer than 30 days';
  end if;
  perform set_config('cortexa.archiving', 'on', true); -- this transaction only
  with gone as (
    delete from public.quiz_attempt_answers
     where created_at < now() - make_interval(days => p_older_than_days)
    returning user_id, question_id, is_correct, created_at
  ), summary as (
    insert into public.quiz_answer_archive as a (user_id, question_id, answers, correct, last_answered_at)
    select user_id, question_id, count(*), count(*) filter (where is_correct), max(created_at)
      from gone group by user_id, question_id
    on conflict (user_id, question_id) do update
      set answers = a.answers + excluded.answers,
          correct = a.correct + excluded.correct,
          last_answered_at = greatest(a.last_answered_at, excluded.last_answered_at)
    returning 1
  )
  select count(*) into v_n from gone;
  perform set_config('cortexa.archiving', '', true);
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function public.safe_timezone(text) from public, anon, authenticated;
revoke all on function public.clear_tombstone() from public, anon, authenticated;
revoke all on function public.register_push(text, text, text, integer) from public, anon;
revoke all on function public.delete_my_account() from public, anon;
revoke all on function public.claim_due_pushes(integer, integer, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.delete_push_subscriptions(uuid[]) from public, anon, authenticated;
revoke all on function public.archive_old_answers(integer) from public, anon, authenticated;
grant execute on function public.register_push(text, text, text, integer) to authenticated;
grant execute on function public.delete_my_account() to authenticated;
grant execute on function public.claim_due_pushes(integer, integer, integer, integer, integer) to service_role;
grant execute on function public.delete_push_subscriptions(uuid[]) to service_role;
grant execute on function public.archive_old_answers(integer) to service_role;
