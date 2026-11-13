-- DB-10 (TEC-36): usage_ledger, monthly_usage, free-tier cap
-- One row per speech-to-text or LLM call. Drives the Free cap (5 lecture-hours
-- a month) and cost per lecture-hour. Holds usage metadata only, never audio
-- or transcript content (CLAUDE.md).

-- The free-tier month: a calendar month in America/Chicago (design doc Q5).
-- The time zone appears only here.
create function public.usage_month_of(ts timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', ts at time zone 'America/Chicago')::date;
$$;

create table public.usage_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid,
  stage text not null
    check (stage in ('asr', 'detection', 'information', 'generation', 'notes')),
  audio_seconds integer check (audio_seconds >= 0),
  input_tokens integer check (input_tokens >= 0),
  output_tokens integer check (output_tokens >= 0),
  cost_usd numeric(10, 4) not null default 0 check (cost_usd >= 0),
  model_version text check (char_length(model_version) <= 200),
  usage_month date not null,  -- filled by trigger; never set by the caller
  created_at timestamptz not null default now(),
  -- Keeps the row (and the hours it used) when the lecture is deleted, so
  -- deleting a lecture doesn't give back free hours.
  foreign key (session_id, user_id)
    references public.lecture_sessions (id, user_id)
    on delete set null (session_id),
  check (stage <> 'asr' or audio_seconds is not null)
);

create index usage_ledger_user_month_idx
  on public.usage_ledger (user_id, usage_month);
create index usage_ledger_session_idx on public.usage_ledger (session_id);

-- Usage counts toward the month the lecture STARTED in, so a lecture running
-- past midnight on the 31st isn't split across two months.
create function public.set_usage_month()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  session_start timestamptz;
begin
  if new.session_id is not null then
    select s.started_at into session_start
    from public.lecture_sessions s
    where s.id = new.session_id;
  end if;
  new.usage_month := public.usage_month_of(coalesce(session_start, now()));
  return new;
end;
$$;

create trigger usage_ledger_set_usage_month
  before insert on public.usage_ledger
  for each row execute function public.set_usage_month();

-- RLS on with no policies: signed-in users can't read the ledger directly,
-- because it holds internal cost data (cost_usd, tokens, model_version).
-- They get their own hours through my_free_tier_usage() below.
alter table public.usage_ledger enable row level security;

-- Totals per user per month, for the backend and cost analysis.
-- security_invoker so RLS on usage_ledger still applies to whoever queries it.
create view public.monthly_usage
with (security_invoker = true) as
select
  user_id,
  usage_month,
  coalesce(sum(audio_seconds) filter (where stage = 'asr'), 0)::bigint as audio_seconds,
  sum(cost_usd) as cost_usd
from public.usage_ledger
group by user_id, usage_month;

revoke all on public.monthly_usage from anon, authenticated;

-- Free-tier cap check, called by the backend before it creates a session.
-- Only checks hours for now. DB-9 replaces this function to also return true
-- for Premium users. A lecture already in progress is never cut off.
create function public.can_start_session(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(l.audio_seconds), 0) < 5 * 3600  -- Free: 5 lecture-hours a month
  from public.usage_ledger l
  where l.user_id = uid
    and l.stage = 'asr'
    and l.usage_month = public.usage_month_of(now());
$$;

revoke execute on function public.can_start_session(uuid) from public, anon, authenticated;
grant execute on function public.can_start_session(uuid) to service_role;

-- What the signed-in student sees: their own hours this month, nothing else.
create function public.my_free_tier_usage()
returns table (used_seconds bigint, limit_seconds integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(l.audio_seconds), 0)::bigint, 5 * 3600
  from public.usage_ledger l
  where l.user_id = (select auth.uid())
    and l.stage = 'asr'
    and l.usage_month = public.usage_month_of(now());
$$;

revoke execute on function public.my_free_tier_usage() from public, anon;
grant execute on function public.my_free_tier_usage() to authenticated;
