-- DB-6 (TEC-34): detection_events
-- One row each time the Detection Agent decides a visual should be generated.
-- Stores only a time window, never transcript text (CLAUDE.md).

-- Lets child tables require that user_id matches the session's owner.
-- service_role bypasses RLS, so this foreign key is what stops the backend
-- from writing a row under the wrong user.
alter table public.lecture_sessions
  add constraint lecture_sessions_id_user_id_key unique (id, user_id);

create table public.detection_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  start_ms integer not null check (start_ms >= 0),  -- ms from session start
  end_ms integer not null,
  confidence real check (confidence between 0 and 1),
  model_version text check (char_length(model_version) <= 200),
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id)
    references public.lecture_sessions (id, user_id) on delete cascade,
  check (end_ms >= start_ms)
);

create index detection_events_session_idx on public.detection_events (session_id);

alter table public.detection_events enable row level security;

create policy "detection_events: read own"
  on public.detection_events for select to authenticated
  using ((select auth.uid()) = user_id);

-- No insert, update or delete policies: only the Detection Agent (service_role)
-- writes. Rows are removed when their lecture session is deleted (cascade).
