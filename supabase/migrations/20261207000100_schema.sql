-- =============================================================================
-- Cortexa schema (plan v3, Section 12): 18 tables + 1 sync helper (sync_tombstones).
--
-- Conventions
--   * Every user-owned row carries user_id → auth.users(id) ON DELETE CASCADE.
--   * Child rows reference parents with a composite FK (parent_id, user_id) so a user can
--     never attach a row to another user's parent, even by guessing a UUID.
--   * Sync metadata (additions to the plan, used by the client outbox/pull engine):
--       updated_at  – client-set "last write" time for last-write-wins (mutable tables).
--       synced_at   – server-set (clock_timestamp) on every write; pull cursor for clients.
--   * Size CHECKs are a server-side guard: never trust the client (plan §13).
-- =============================================================================


-- ---------------------------------------------------------------------------
-- profiles (id = auth uid)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  display_name         text check (char_length(display_name) <= 80),
  output_language      text not null default 'en' check (output_language in ('en', 'fil', 'match')),
  daily_reminder_time  time,
  timezone             text not null default 'Asia/Manila' check (char_length(timezone) <= 64),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  synced_at            timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- subjects
-- ---------------------------------------------------------------------------
create table public.subjects (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  color_hex   text not null default '#1F45D6' check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  icon        text check (char_length(icon) <= 40),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  synced_at   timestamptz not null default clock_timestamp(),
  unique (id, user_id)
);

-- ---------------------------------------------------------------------------
-- lessons
-- ---------------------------------------------------------------------------
create table public.lessons (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  subject_id       uuid not null,
  title            text not null check (char_length(title) between 1 and 160),
  status           text not null default 'queued'
                     check (status in ('queued', 'processing', 'ready', 'basic', 'failed')),
  error_message    text check (char_length(error_message) <= 1000),
  generation_mode  text check (generation_mode in ('ai', 'byok', 'no_ai')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  synced_at        timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- sources (original file deleted after extraction by default → storage_path null)
-- ---------------------------------------------------------------------------
create table public.sources (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  lesson_id     uuid not null,
  source_type   text not null check (source_type in ('pdf', 'docx', 'pptx', 'txt', 'image', 'manual')),
  file_hash     text check (file_hash ~ '^[0-9a-f]{64}$'),
  storage_path  text check (char_length(storage_path) <= 512),
  page_count    integer check (page_count between 0 and 50),
  word_count    integer check (word_count between 0 and 15000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  synced_at     timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- source_chunks
-- ---------------------------------------------------------------------------
create table public.source_chunks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  source_id    uuid not null,
  chunk_index  integer not null check (chunk_index between 0 and 999),
  heading      text check (char_length(heading) <= 300),
  text         text not null check (char_length(text) <= 20000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  synced_at    timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  unique (source_id, chunk_index),
  foreign key (source_id, user_id) references public.sources (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- generation_jobs (written by the relay with the service role; users read their own)
-- ---------------------------------------------------------------------------
create table public.generation_jobs (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  lesson_id      uuid not null,
  step           text not null check (step in ('call1_reviewer', 'call2_items', 'regenerate_item', 'explain')),
  status         text not null default 'queued'
                   check (status in ('queued', 'running', 'done', 'failed', 'deferred')),
  attempts       integer not null default 0,
  provider       text,
  model          text,
  input_tokens   integer,
  output_tokens  integer,
  error          text,
  run_after      timestamptz,
  started_at     timestamptz,
  finished_at    timestamptz,
  created_at     timestamptz not null default now(),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- provider_usage (global, service-role only; no user_id by design)
-- ---------------------------------------------------------------------------
create table public.provider_usage (
  provider        text not null,
  usage_date      date not null default (now() at time zone 'utc')::date,
  requests        integer not null default 0,
  input_tokens    bigint not null default 0,
  output_tokens   bigint not null default 0,
  cooldown_until  timestamptz,
  cooldown_level  integer not null default 0,
  primary key (provider, usage_date)
);

-- ---------------------------------------------------------------------------
-- user_daily_usage (written by the relay; users read their own)
-- ---------------------------------------------------------------------------
create table public.user_daily_usage (
  user_id     uuid not null references auth.users (id) on delete cascade,
  usage_date  date not null default (now() at time zone 'utc')::date,
  uploads     integer not null default 0,
  ai_calls    integer not null default 0,
  primary key (user_id, usage_date)
);

-- ---------------------------------------------------------------------------
-- reviewers
-- ---------------------------------------------------------------------------
create table public.reviewers (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  lesson_id         uuid not null,
  summary_markdown  text not null default '' check (char_length(summary_markdown) <= 100000),
  key_terms_json    jsonb not null default '[]'::jsonb,
  edited            boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  synced_at         timestamptz not null default clock_timestamp(),
  unique (lesson_id),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- flashcards (FSRS state computed on device)
-- ---------------------------------------------------------------------------
create table public.flashcards (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users (id) on delete cascade,
  lesson_id         uuid not null,
  source_chunk_id   uuid,
  front_text        text not null check (char_length(front_text) between 1 and 2000),
  back_text         text not null check (char_length(back_text) between 1 and 4000),
  fsrs_state        smallint not null default 0 check (fsrs_state between 0 and 3),
  stability         double precision not null default 0,
  difficulty        double precision not null default 0,
  due_at            timestamptz not null default now(),
  reps              integer not null default 0,
  lapses            integer not null default 0,
  last_reviewed_at  timestamptz,
  edited            boolean not null default false,
  flagged           boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  synced_at         timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade,
  foreign key (source_chunk_id, user_id) references public.source_chunks (id, user_id)
    on delete set null (source_chunk_id)
);

-- ---------------------------------------------------------------------------
-- flashcard_reviews (append-only)
-- ---------------------------------------------------------------------------
create table public.flashcard_reviews (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  flashcard_id   uuid not null,
  rating         smallint not null check (rating between 1 and 4),
  reviewed_at    timestamptz not null default now(),
  elapsed_days   double precision not null default 0,
  synced_at      timestamptz not null default clock_timestamp(),
  foreign key (flashcard_id, user_id) references public.flashcards (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- questions
-- ---------------------------------------------------------------------------
create table public.questions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  lesson_id        uuid not null,
  source_chunk_id  uuid,
  subtopic         text check (char_length(subtopic) <= 160),
  question_type    text not null check (question_type in ('mcq', 'tf', 'identification')),
  prompt           text not null check (char_length(prompt) between 1 and 2000),
  options_json     jsonb not null default '[]'::jsonb,
  correct_answer   text not null check (char_length(correct_answer) <= 1000),
  explanation      text check (char_length(explanation) <= 4000),
  source_quote     text check (char_length(source_quote) <= 1000),
  edited           boolean not null default false,
  flagged          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  synced_at        timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade,
  foreign key (source_chunk_id, user_id) references public.source_chunks (id, user_id)
    on delete set null (source_chunk_id)
);

-- ---------------------------------------------------------------------------
-- quiz_attempts
-- ---------------------------------------------------------------------------
create table public.quiz_attempts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  subject_id       uuid not null,
  lesson_id        uuid,
  mode             text not null check (mode in ('lesson_instant', 'lesson_exam', 'subject_exam', 'weak_topics')),
  score            integer not null default 0,
  total_questions  integer not null default 0 check (total_questions between 0 and 200),
  started_at       timestamptz not null default now(),
  completed_at     timestamptz,
  updated_at       timestamptz not null default now(),
  synced_at        timestamptz not null default clock_timestamp(),
  unique (id, user_id),
  foreign key (subject_id, user_id) references public.subjects (id, user_id) on delete cascade,
  foreign key (lesson_id, user_id) references public.lessons (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- quiz_attempt_answers (append-only)
-- ---------------------------------------------------------------------------
create table public.quiz_attempt_answers (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  attempt_id   uuid not null,
  question_id  uuid not null,
  answer       text check (char_length(answer) <= 1000),
  is_correct   boolean not null,
  time_ms      integer check (time_ms >= 0),
  created_at   timestamptz not null default now(),
  synced_at    timestamptz not null default clock_timestamp(),
  foreign key (attempt_id, user_id) references public.quiz_attempts (id, user_id) on delete cascade,
  foreign key (question_id, user_id) references public.questions (id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- flags
-- ---------------------------------------------------------------------------
create table public.flags (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  item_type   text not null check (item_type in ('flashcard', 'question', 'reviewer')),
  item_id     uuid not null,
  reason      text check (char_length(reason) <= 500),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  synced_at   timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- push_subscriptions
-- ---------------------------------------------------------------------------
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  endpoint    text not null check (char_length(endpoint) <= 1024),
  p256dh      text not null check (char_length(p256dh) <= 256),
  auth        text not null check (char_length(auth) <= 128),
  created_at  timestamptz not null default now(),
  unique (user_id, endpoint)
);

-- ---------------------------------------------------------------------------
-- client_errors (Sentry fallback) and events (PostHog fallback)
-- ---------------------------------------------------------------------------
create table public.client_errors (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users (id) on delete cascade,
  message      text not null check (char_length(message) <= 2000),
  stack        text check (char_length(stack) <= 10000),
  app_version  text check (char_length(app_version) <= 40),
  created_at   timestamptz not null default now()
);

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) <= 80),
  props_json  jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- sync_tombstones (helper, not in plan §12): lets other devices learn about deletes,
-- including rows removed by ON DELETE CASCADE.
-- ---------------------------------------------------------------------------
create table public.sync_tombstones (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  table_name  text not null,
  row_id      uuid not null,
  deleted_at  timestamptz not null default now(),
  synced_at   timestamptz not null default clock_timestamp()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index on public.subjects (user_id, synced_at);
create index on public.lessons (user_id, synced_at);
create index on public.lessons (subject_id);
create index on public.sources (user_id, synced_at);
create index on public.sources (lesson_id);
create index on public.sources (user_id, file_hash);
create index on public.source_chunks (user_id, synced_at);
create index on public.generation_jobs (user_id, lesson_id);
create index on public.generation_jobs (status, run_after);
create index on public.reviewers (user_id, synced_at);
create index on public.flashcards (user_id, synced_at);
create index on public.flashcards (lesson_id);
create index on public.flashcards (user_id, due_at);
create index on public.flashcard_reviews (user_id, synced_at);
create index on public.flashcard_reviews (flashcard_id);
create index on public.questions (user_id, synced_at);
create index on public.questions (lesson_id);
create index on public.quiz_attempts (user_id, synced_at);
create index on public.quiz_attempt_answers (user_id, synced_at);
create index on public.quiz_attempt_answers (attempt_id);
create index on public.quiz_attempt_answers (question_id);
create index on public.flags (user_id, synced_at);
create index on public.profiles (synced_at);
create index on public.sync_tombstones (user_id, synced_at);
create index on public.client_errors (created_at);
create index on public.events (created_at);
