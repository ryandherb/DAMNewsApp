-- DB-4 (TEC-30): classes and lecture_sessions

create table public.classes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  subject text not null default 'other'
    check (subject in ('math', 'econ', 'history', 'other')),
  term text check (char_length(term) <= 50),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)  -- lets a session require a class owned by the same user
);

create index classes_user_id_idx on public.classes (user_id);

alter table public.classes enable row level security;

create policy "classes: manage own"
  on public.classes for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create table public.lecture_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  class_id uuid not null,
  title text check (char_length(title) <= 200),
  status text not null default 'recording'
    check (status in ('recording', 'processing', 'complete', 'failed')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_ms integer check (duration_ms >= 0),
  consent_ack_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (class_id, user_id)
    references public.classes (id, user_id) on delete cascade,
  check (ended_at is null or ended_at >= started_at)
);

create index lecture_sessions_user_started_idx
  on public.lecture_sessions (user_id, started_at desc);
create index lecture_sessions_class_idx on public.lecture_sessions (class_id);

alter table public.lecture_sessions enable row level security;

create policy "lecture_sessions: read own"
  on public.lecture_sessions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "lecture_sessions: rename own"
  on public.lecture_sessions for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "lecture_sessions: delete own"
  on public.lecture_sessions for delete to authenticated
  using ((select auth.uid()) = user_id);

-- No insert policy: only the backend (service_role) creates sessions, so the
-- consent and usage-cap checks run server-side (CLAUDE.md).
-- Signed-in users may change the title and nothing else.
revoke update on public.lecture_sessions from authenticated;
grant update (title) on public.lecture_sessions to authenticated;
