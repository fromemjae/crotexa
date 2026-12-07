-- =============================================================================
-- Sync triggers and helper functions
--   * set_synced_at      – stamps synced_at on every insert/update (pull cursor).
--   * lww_guard          – last-write-wins: drops an UPDATE whose updated_at is older than the
--                          stored row (stale offline edits lose quietly), pins user_id/created_at.
--   * append_only_guard  – review logs and quiz answers can never be edited.
--   * record_tombstone   – remembers deletes (incl. cascades) so other devices can pull them.
--   * handle_new_user    – creates the profile row at signup.
--   * keepalive          – tiny read used by the daily GitHub Actions ping (plan §9).
-- =============================================================================

create or replace function public.set_synced_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.synced_at := clock_timestamp();
  return new;
end;
$$;

create or replace function public.lww_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return null; -- stale write: keep the newer server row
  end if;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  return new;
end;
$$;

-- profiles has no user_id column (id is the user)
create or replace function public.lww_guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.updated_at < old.updated_at then
    return null;
  end if;
  new.id := old.id;
  new.created_at := old.created_at;
  return new;
end;
$$;

create or replace function public.append_only_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    return null; -- duplicates from a retried outbox push are ignored, never rewritten
  end if;
  return new;
end;
$$;

create or replace function public.record_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Skip when the whole account is being deleted (the auth.users row is already gone),
  -- otherwise the tombstone's own FK would abort account deletion.
  if exists (select 1 from auth.users where id = old.user_id) then
    insert into public.sync_tombstones (user_id, table_name, row_id)
    values (old.user_id, tg_table_name, old.id);
  end if;
  return old;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Daily keep-alive: a real (cheap) database read through PostgREST.
create or replace function public.keepalive()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select now();
$$;

-- ---------------------------------------------------------------------------
-- Attach triggers
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  mutable_tables text[] := array[
    'subjects', 'lessons', 'sources', 'source_chunks', 'reviewers',
    'flashcards', 'questions', 'quiz_attempts', 'flags'
  ];
  append_tables text[] := array['flashcard_reviews', 'quiz_attempt_answers'];
begin
  foreach t in array mutable_tables || append_tables || array['profiles'] loop
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function public.set_synced_at()',
      t || '_synced_at', t);
  end loop;

  foreach t in array mutable_tables loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.lww_guard()',
      t || '_lww', t);
  end loop;

  foreach t in array append_tables loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function public.append_only_guard()',
      t || '_append_only', t);
  end loop;

  foreach t in array mutable_tables || append_tables loop
    execute format(
      'create trigger %I after delete on public.%I for each row execute function public.record_tombstone()',
      t || '_tombstone', t);
  end loop;
end;
$$;

create trigger profiles_lww
  before update on public.profiles
  for each row execute function public.lww_guard_profile();
