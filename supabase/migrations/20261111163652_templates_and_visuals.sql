-- DB-7 (TEC-38): templates and visuals

-- ---------------------------------------------------------------------------
-- templates: the catalog the Information Agent picks from. One row per version.
-- Rendering code lives in the app; this table is the registry plus the JSON
-- schema the Generation Agent's output must match.
-- ---------------------------------------------------------------------------
create table public.templates (
  id uuid primary key default gen_random_uuid(),
  key text not null check (key ~ '^[a-z0-9_]+\.[a-z0-9_]+$'),  -- e.g. econ.supply_demand
  version integer not null check (version >= 1),
  subject text not null check (subject in ('math', 'econ', 'history', 'other')),
  -- Matches the Visual `type` union in CLAUDE.md, plus `timeline` (see design doc Q14).
  kind text not null check (kind in ('graph', 'equation', 'table', 'flowchart', 'timeline')),
  json_schema jsonb not null check (jsonb_typeof(json_schema) = 'object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (key, version)
);

alter table public.templates enable row level security;

create policy "templates: readable by signed-in users"
  on public.templates for select to authenticated
  using (true);

-- No write policies: templates change only through migrations or seed data.
-- Old versions are deactivated (is_active = false), never deleted, because
-- saved visuals point at the exact version they were generated with.

-- ---------------------------------------------------------------------------
-- visuals: generated graphs, equations, tables, flowcharts and timelines.
-- Dynamic visuals are updated in place: payload is overwritten and
-- current_rev goes up by one. No revision history in P0 (design doc Q11).
-- ---------------------------------------------------------------------------

-- Lets visuals require that their detection event belongs to the same session.
alter table public.detection_events
  add constraint detection_events_id_session_id_key unique (id, session_id);

create table public.visuals (
  id uuid primary key default gen_random_uuid(),  -- the backend may supply its own id
  session_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  detection_event_id uuid,
  template_id uuid not null references public.templates (id),
  -- Static vs dynamic is a property of the instance, not the template (CLAUDE.md).
  mode text not null check (mode in ('static', 'dynamic')),
  payload jsonb not null
    check (jsonb_typeof(payload) = 'object')
    check (octet_length(payload::text) <= 65536),  -- 64 KB cap; adjust if needed
  confidence real not null check (confidence between 0 and 1),
  current_rev integer not null default 1 check (current_rev >= 1),
  source_start_ms integer not null check (source_start_ms >= 0),  -- ms from session start
  source_end_ms integer not null,
  model_version text check (char_length(model_version) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (session_id, user_id)
    references public.lecture_sessions (id, user_id) on delete cascade,
  foreign key (detection_event_id, session_id)
    references public.detection_events (id, session_id)
    on delete set null (detection_event_id),
  check (source_end_ms >= source_start_ms)
);

create index visuals_session_start_idx on public.visuals (session_id, source_start_ms);
create index visuals_template_idx on public.visuals (template_id);

-- Keep updated_at current on every update (reusable by later tables).
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger visuals_set_updated_at
  before update on public.visuals
  for each row execute function public.set_updated_at();

alter table public.visuals enable row level security;

create policy "visuals: read own"
  on public.visuals for select to authenticated
  using ((select auth.uid()) = user_id);

-- No insert, update or delete policies: only the Generation Agent (service_role)
-- writes. A retracted visual (visual.retract) is deleted by the backend.
-- Rows are removed when their lecture session is deleted (cascade).
