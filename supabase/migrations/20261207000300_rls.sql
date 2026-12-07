-- =============================================================================
-- Row-Level Security (plan §13): every table, user_id = auth.uid().
-- `(select auth.uid())` is evaluated once per statement (Supabase perf guidance).
-- The anon role gets nothing except the keepalive() RPC.
-- =============================================================================

revoke all on all tables in schema public from anon;
revoke all on all functions in schema public from anon, authenticated;
grant execute on function public.keepalive() to anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'subjects', 'lessons', 'sources', 'source_chunks', 'generation_jobs',
    'provider_usage', 'user_daily_usage', 'reviewers', 'flashcards', 'flashcard_reviews',
    'questions', 'quiz_attempts', 'quiz_attempt_answers', 'flags', 'push_subscriptions',
    'client_errors', 'events', 'sync_tombstones'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end;
$$;

-- profiles: own row only (insert happens via handle_new_user; upsert from client allowed)
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Full CRUD on own rows: editable study content
do $$
declare
  t text;
begin
  foreach t in array array[
    'subjects', 'lessons', 'sources', 'source_chunks', 'reviewers',
    'flashcards', 'questions', 'quiz_attempts', 'flags', 'push_subscriptions'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_update', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))',
      t || '_delete', t);
  end loop;
end;
$$;

-- Append-only logs: read + insert (rows go away only through parent cascades)
do $$
declare
  t text;
begin
  foreach t in array array['flashcard_reviews', 'quiz_attempt_answers'] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_select', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t || '_insert', t);
  end loop;
end;
$$;

-- Written only by the relay (service role); users may read their own
create policy generation_jobs_select on public.generation_jobs for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_daily_usage_select on public.user_daily_usage for select to authenticated
  using (user_id = (select auth.uid()));
create policy sync_tombstones_select on public.sync_tombstones for select to authenticated
  using (user_id = (select auth.uid()));

-- Telemetry fallbacks: write-only for users
create policy client_errors_insert on public.client_errors for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy events_insert on public.events for insert to authenticated
  with check (user_id = (select auth.uid()));

-- provider_usage: no policies → only the service role (relay) can touch it.

-- Table privileges for signed-in users (RLS still applies on top)
grant select, insert, update, delete on
  public.subjects, public.lessons, public.sources, public.source_chunks, public.reviewers,
  public.flashcards, public.questions, public.quiz_attempts, public.flags, public.push_subscriptions
  to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert on public.flashcard_reviews, public.quiz_attempt_answers to authenticated;
grant select on public.generation_jobs, public.user_daily_usage, public.sync_tombstones to authenticated;
grant insert on public.client_errors, public.events to authenticated;
