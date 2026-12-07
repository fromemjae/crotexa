-- =============================================================================
-- Phase 4 hardening (plan §13, §9, §17)
--   * relay_rate_limits + relay_rate_limit() – fixed-window burst limits per user and per
--     (hashed) IP for the AI relay, shared by both relay hosts. Service role only.
--   * generation_jobs.step gains 'ocr' (vision OCR of scanned pages through the relay).
--   * is_admin() / admin_overview() – the in-app admin usage page. An admin is a user whose
--     app_metadata.role is 'admin' (settable only with the service role / SQL editor).
-- =============================================================================

create table public.relay_rate_limits (
  bucket        text not null check (char_length(bucket) <= 100),
  window_start  timestamptz not null,
  hits          integer not null default 0,
  primary key (bucket, window_start)
);
alter table public.relay_rate_limits enable row level security;
alter table public.relay_rate_limits force row level security;
revoke all on public.relay_rate_limits from public, anon, authenticated;

-- Counts one hit in the current window; true while the bucket is within p_max.
create or replace function public.relay_rate_limit(p_bucket text, p_window_seconds integer, p_max integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into public.relay_rate_limits as r (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;
  -- Housekeeping: old windows are useless; ~2% of calls sweep them.
  if random() < 0.02 then
    delete from public.relay_rate_limits where window_start < now() - interval '1 hour';
  end if;
  return v_hits <= p_max;
end;
$$;
revoke all on function public.relay_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.relay_rate_limit(text, integer, integer) to service_role;

alter table public.generation_jobs drop constraint generation_jobs_step_check;
alter table public.generation_jobs add constraint generation_jobs_step_check
  check (step in ('call1_reviewer', 'call2_items', 'regenerate_item', 'explain', 'ocr'));

-- ---------------------------------------------------------------------------
-- Admin usage page
-- ---------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;
grant execute on function public.is_admin() to authenticated;

-- One JSON snapshot: provider usage today, jobs and errors in the last 24 h, and free-tier
-- usage (database, storage, monthly active users). Raises for anyone but an admin.
-- p_upload_limit comes from src/config/relay.ts (limits live in config, not SQL).
create or replace function public.admin_overview(p_upload_limit integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if not public.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'generated_at', now(),
    'providers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'provider', provider, 'requests', requests, 'tokens', input_tokens + output_tokens,
        'cooldown_until', cooldown_until) order by provider)
      from public.provider_usage where usage_date = v_today), '[]'::jsonb),
    'jobs_24h', coalesce((
      select jsonb_object_agg(status, n) from (
        select status, count(*) as n from public.generation_jobs
        where created_at > now() - interval '24 hours' group by status) s), '{}'::jsonb),
    'users_at_upload_limit_today', (
      select count(*) from public.user_daily_usage where usage_date = v_today and uploads >= p_upload_limit),
    'errors_24h', (select count(*) from public.client_errors where created_at > now() - interval '24 hours'),
    'recent_errors', coalesce((
      select jsonb_agg(jsonb_build_object('message', left(message, 200), 'at', created_at))
      from (select message, created_at from public.client_errors order by created_at desc limit 8) e), '[]'::jsonb),
    'events_24h', coalesce((
      select jsonb_object_agg(name, n) from (
        select name, count(*) as n from public.events
        where created_at > now() - interval '24 hours' group by name) ev), '{}'::jsonb),
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects),
    'monthly_active_users', (select count(*) from auth.users where last_sign_in_at > now() - interval '30 days'),
    'total_users', (select count(*) from auth.users)
  );
end;
$$;
revoke all on function public.admin_overview(integer) from public, anon;
grant execute on function public.admin_overview(integer) to authenticated;
