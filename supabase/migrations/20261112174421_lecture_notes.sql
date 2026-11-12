-- DB-8 (TEC-35): lecture_notes
-- One set of generated notes per lecture session (design doc Q4). The
-- Generation Agent upserts on session_id as the lecture goes on.
-- Notes are saved; the transcript they come from is not (CLAUDE.md).

create table public.lecture_notes (
  session_id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  content text not null default ''
    check (octet_length(content) <= 262144),  -- 256 KB cap; adjust if needed
  model_version text check (char_length(model_version) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, user_id)
    references public.lecture_sessions (id, user_id) on delete cascade
);

-- set_updated_at() was created in the templates_and_visuals migration (DB-7).
create trigger lecture_notes_set_updated_at
  before update on public.lecture_notes
  for each row execute function public.set_updated_at();

alter table public.lecture_notes enable row level security;

create policy "lecture_notes: read own"
  on public.lecture_notes for select to authenticated
  using ((select auth.uid()) = user_id);

-- No insert, update or delete policies: only the Generation Agent (service_role)
-- writes. Notes are removed when their lecture session is deleted (cascade).
