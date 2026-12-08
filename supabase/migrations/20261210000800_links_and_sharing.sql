-- =============================================================================
-- Phase 6 (plan §14 "Post-MVP"): web / YouTube lessons and shared decks
--   * sources: two new types and where the text came from.
--   * shared_decks: a copy of one lesson's reviewer, cards and questions behind an unguessable
--     link. Never the source text, the study history or the owner's name.
--   * deck_reports: three different students reporting a deck hides it until an admin looks.
-- The limits below are enforced here because clients can't be trusted with them;
-- src/config/sharing.ts mirrors them for the UI and tests/unit/migrations.test.ts compares the two.
-- Run this BEFORE deploying the matching app version.
-- =============================================================================

alter table public.sources drop constraint sources_source_type_check;
alter table public.sources add constraint sources_source_type_check
  check (source_type in ('pdf', 'docx', 'pptx', 'txt', 'image', 'manual', 'web', 'youtube'));
alter table public.sources add column source_url text
  check (char_length(source_url) <= 2048 and source_url ~ '^https?://');

create table public.shared_decks (
  id          uuid primary key default gen_random_uuid(), -- the link's secret (122 random bits)
  user_id     uuid not null references auth.users (id) on delete cascade,
  lesson_id   uuid not null,
  title       text not null check (char_length(title) between 1 and 160),
  payload     jsonb not null,
  hidden      boolean not null default false,
  reviewed    boolean not null default false, -- an admin looked: reports no longer hide it
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  unique (user_id, lesson_id),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade
);
create index on public.shared_decks (expires_at);

create table public.deck_reports (
  deck_id     uuid not null references public.shared_decks (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  reason      text check (char_length(reason) <= 300),
  created_at  timestamptz not null default now(),
  primary key (deck_id, user_id)
);

alter table public.shared_decks enable row level security;
alter table public.shared_decks force row level security;
alter table public.deck_reports enable row level security;
alter table public.deck_reports force row level security;
revoke all on public.shared_decks, public.deck_reports from public, anon, authenticated;
-- Owners see and remove their own decks; everything else goes through the functions.
grant select, delete on public.shared_decks to authenticated;
create policy shared_decks_select on public.shared_decks for select to authenticated using (user_id = (select auth.uid()));
create policy shared_decks_delete on public.shared_decks for delete to authenticated using (user_id = (select auth.uid()));

-- Creates or refreshes the link for one of the caller's lessons; the link stays the same.
create or replace function public.share_deck(p_lesson_id uuid, p_title text, p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_bytes constant integer := 200000;
  c_max_decks constant integer := 20;
  c_days      constant integer := 120;
  v_user uuid := auth.uid();
  v_row public.shared_decks;
begin
  if v_user is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text) > c_max_bytes then
    raise exception 'deck too large' using errcode = '54000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 8)); -- two taps can't pass the limit together
  delete from public.shared_decks where expires_at < now();
  if (select count(*) from public.shared_decks where user_id = v_user and lesson_id <> p_lesson_id) >= c_max_decks then
    raise exception 'too many shared decks' using errcode = '53400';
  end if;
  insert into public.shared_decks as d (user_id, lesson_id, title, payload, expires_at)
  values (v_user, p_lesson_id, p_title, p_payload, now() + make_interval(days => c_days))
  on conflict (user_id, lesson_id) do update
    set title = excluded.title, payload = excluded.payload, expires_at = excluded.expires_at,
        reviewed = false -- new content: an earlier "looks fine" no longer applies
  returning d.* into v_row;
  return jsonb_build_object('id', v_row.id, 'expires_at', v_row.expires_at);
end;
$$;

-- Opens a deck by its link. Null when it doesn't exist, has expired or is hidden.
create or replace function public.get_shared_deck(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', id, 'title', title, 'payload', payload, 'mine', user_id = auth.uid(), 'expires_at', expires_at)
  from public.shared_decks
  where id = p_id and expires_at > now() and auth.uid() is not null
    and (not hidden or user_id = auth.uid() or public.is_admin());
$$;

create or replace function public.report_shared_deck(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_hide_after constant integer := 3;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '42501';
  end if;
  insert into public.deck_reports (deck_id, user_id, reason)
  select id, auth.uid(), left(p_reason, 300) from public.shared_decks where id = p_id and user_id <> auth.uid()
  on conflict do nothing;
  update public.shared_decks set hidden = true
   where id = p_id and not reviewed and (select count(*) from public.deck_reports where deck_id = p_id) >= c_hide_after;
end;
$$;

create or replace function public.admin_reported_decks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'hidden', d.hidden, 'reports', r.n, 'reasons', r.reasons) order by r.n desc)
    from public.shared_decks d
    join (select deck_id, count(*) as n, jsonb_agg(reason) filter (where reason is not null) as reasons
          from public.deck_reports group by deck_id) r on r.deck_id = d.id
    where not d.reviewed), '[]'::jsonb);
end;
$$;

-- The admin's decision: keep it up (reports stop counting) or take it down.
create or replace function public.admin_review_deck(p_id uuid, p_hide boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  update public.shared_decks set hidden = p_hide, reviewed = true where id = p_id;
end;
$$;

revoke all on function public.share_deck(uuid, text, jsonb) from public, anon;
revoke all on function public.get_shared_deck(uuid) from public, anon;
revoke all on function public.report_shared_deck(uuid, text) from public, anon;
revoke all on function public.admin_reported_decks() from public, anon;
revoke all on function public.admin_review_deck(uuid, boolean) from public, anon;
grant execute on function public.share_deck(uuid, text, jsonb) to authenticated;
grant execute on function public.get_shared_deck(uuid) to authenticated;
grant execute on function public.report_shared_deck(uuid, text) to authenticated;
grant execute on function public.admin_reported_decks() to authenticated;
grant execute on function public.admin_review_deck(uuid, boolean) to authenticated;
