-- =============================================================================
-- AI relay support (plan §5.2, §6, §2.2)
--   * record_provider_usage / set_provider_cooldown – shared per-UTC-day provider budgets and
--     exponential cooldowns, so the Supabase and Cloudflare relays see one budget.
--   * adjust_user_quota – atomic per-user daily limit on the shared free quota (refundable).
--   * originals bucket – private storage for the opt-in "keep original file" setting.
-- All functions are callable by the relay's service role only.
-- =============================================================================

create or replace function public.record_provider_usage(
  p_provider text, p_day date, p_requests integer, p_input bigint, p_output bigint
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.provider_usage (provider, usage_date, requests, input_tokens, output_tokens)
  values (p_provider, p_day, p_requests, p_input, p_output)
  on conflict (provider, usage_date) do update
    set requests      = provider_usage.requests + excluded.requests,
        input_tokens  = provider_usage.input_tokens + excluded.input_tokens,
        output_tokens = provider_usage.output_tokens + excluded.output_tokens;
$$;

create or replace function public.set_provider_cooldown(p_provider text, p_until timestamptz, p_level integer)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.provider_usage (provider, usage_date, cooldown_until, cooldown_level)
  values (p_provider, (now() at time zone 'utc')::date, p_until, p_level)
  on conflict (provider, usage_date) do update
    set cooldown_until = excluded.cooldown_until,
        cooldown_level = excluded.cooldown_level;
$$;

-- Returns true when the change was applied. A positive delta only applies while the total stays
-- within p_limit; a negative delta (refund after a provider outage) always applies, floored at 0.
create or replace function public.adjust_user_quota(p_user uuid, p_kind text, p_limit integer, p_delta integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
begin
  if p_kind not in ('upload', 'ai_call') then
    raise exception 'unknown quota kind %', p_kind;
  end if;
  insert into public.user_daily_usage (user_id, usage_date) values (p_user, v_day)
  on conflict (user_id, usage_date) do nothing;

  if p_kind = 'upload' then
    update public.user_daily_usage
       set uploads = greatest(0, uploads + p_delta)
     where user_id = p_user and usage_date = v_day
       and (p_delta <= 0 or uploads + p_delta <= p_limit);
  else
    update public.user_daily_usage
       set ai_calls = greatest(0, ai_calls + p_delta)
     where user_id = p_user and usage_date = v_day
       and (p_delta <= 0 or ai_calls + p_delta <= p_limit);
  end if;
  return found;
end;
$$;

revoke all on function public.record_provider_usage(text, date, integer, bigint, bigint) from public, anon, authenticated;
revoke all on function public.set_provider_cooldown(text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.adjust_user_quota(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.record_provider_usage(text, date, integer, bigint, bigint) to service_role;
grant execute on function public.set_provider_cooldown(text, timestamptz, integer) to service_role;
grant execute on function public.adjust_user_quota(uuid, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- Private bucket for originals the student chose to keep: {user_id}/{source_id}.{ext}
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('originals', 'originals', false, 31457280)
on conflict (id) do nothing;

create policy "originals: read own" on storage.objects for select to authenticated
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "originals: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "originals: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'originals' and (storage.foldername(name))[1] = (select auth.uid())::text);
