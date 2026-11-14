-- DB-12 (TEC-42): constraints, cascades, the free-tier cap and account deletion.
-- Runs as postgres, standing in for the backend (service_role bypasses RLS,
-- so these constraints are what protect the data from backend bugs).
-- Run with: npx supabase test db

begin;
create extension if not exists pgtap with schema extensions;

select plan(36);

-- Fixture: users A and B, a class each, a lecture for A that started now,
-- and one for A that started at 11:30pm on Oct 31 (Chicago time).
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local', '{"display_name":"Ada"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local', null);

insert into public.classes (id, user_id, name, subject) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'M 408C', 'math'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'ECO 304K', 'econ');

insert into public.lecture_sessions (id, user_id, class_id, consent_ack_at, started_at) values
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000', now(), now()),
  ('a2100000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000', now(), '2026-10-31 23:30 America/Chicago'),
  ('b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'b1000000-0000-0000-0000-000000000000', now(), now());

insert into public.detection_events (id, session_id, user_id, start_ms, end_ms) values
  ('a3000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 1000),
  ('b3000000-0000-0000-0000-000000000000', 'b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 0, 1000);

insert into public.templates (id, key, version, subject, kind, json_schema) values
  ('c0000000-0000-0000-0000-000000000000', 'test.graph', 1, 'math', 'graph', '{"type":"object"}');

-- ---------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'), 'Ada', 'signup trigger copies display_name from signup metadata');
select is((select count(*) from public.profiles), 2::bigint, 'signup trigger creates one profile per user');

-- ---------------------------------------------------------------------------
-- Classes and sessions
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.classes (user_id, name, subject) values ('aaaaaaaa-0000-0000-0000-000000000001', 'x', 'biology')$$, '23514', null, 'classes: subject must be an allowed value');
select throws_ok($$insert into public.classes (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', '')$$, '23514', null, 'classes: name cannot be empty');
select throws_ok($$insert into public.lecture_sessions (user_id, class_id, consent_ack_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'b1000000-0000-0000-0000-000000000000', now())$$, '23503', null, 'lecture_sessions: cannot use another user''s class');
select throws_ok($$insert into public.lecture_sessions (user_id, class_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000')$$, '23502', null, 'lecture_sessions: recording consent is required');
select throws_ok($$insert into public.lecture_sessions (user_id, class_id, consent_ack_at, started_at, ended_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000', now(), now(), now() - interval '1 hour')$$, '23514', null, 'lecture_sessions: cannot end before it starts');

-- ---------------------------------------------------------------------------
-- Detection events, visuals, notes
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.detection_events (session_id, user_id, start_ms, end_ms) values ('a2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 0, 1)$$, '23503', null, 'detection_events: user must own the session');
select throws_ok($$insert into public.detection_events (session_id, user_id, start_ms, end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 5, 1)$$, '23514', null, 'detection_events: window cannot end before it starts');

select throws_ok($$insert into public.visuals (session_id, user_id, detection_event_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'b3000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'static', 'Graph', '{}', 0.9, 0, 1)$$, '23503', null, 'visuals: detection event must be from the same session');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', 'Graph', '{}', 1.5, 0, 1)$$, '23514', null, 'visuals: confidence must be between 0 and 1');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', 'Graph', '[1,2]', 0.9, 0, 1)$$, '23514', null, 'visuals: payload must be a JSON object');

insert into public.visuals (id, session_id, user_id, detection_event_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values
  ('a4000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'dynamic', 'Supply and demand', '{"curves":1}', 0.9, 0, 1000);
update public.visuals set payload = '{"curves":2}', current_rev = current_rev + 1, source_end_ms = 2000
  where id = 'a4000000-0000-0000-0000-000000000000';
select is((select current_rev from public.visuals where id = 'a4000000-0000-0000-0000-000000000000'), 2, 'visuals: dynamic update bumps current_rev');

select throws_ok($$insert into public.lecture_notes (session_id, user_id, content) values ('a2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'x')$$, '23503', null, 'lecture_notes: user must own the session');
insert into public.lecture_notes (session_id, user_id, content) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'v1')
  on conflict (session_id) do update set content = excluded.content;
insert into public.lecture_notes (session_id, user_id, content) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'v2')
  on conflict (session_id) do update set content = excluded.content;
select is((select content from public.lecture_notes where session_id = 'a2000000-0000-0000-0000-000000000000'), 'v2', 'lecture_notes: upsert keeps one row per session');

-- ---------------------------------------------------------------------------
-- DB-18: visual titles (InformationDecision.title: trimmed, 1-80 characters)
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', '{}', 0.9, 0, 1)$$, '23502', null, 'visuals: title is required');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', '', '{}', 0.9, 0, 1)$$, '23514', null, 'visuals: title cannot be empty');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', repeat('a', 81), '{}', 0.9, 0, 1)$$, '23514', null, 'visuals: title is at most 80 characters');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', ' Padded ', '{}', 0.9, 0, 1)$$, '23514', null, 'visuals: title must be trimmed');

-- ---------------------------------------------------------------------------
-- DB-18: one active version per template key
-- ---------------------------------------------------------------------------
select is((select count(*) from public.templates where key = 'econ.graph' and is_active), 1::bigint, 'templates: a seeded key resolves to exactly one active row');
select throws_ok($$insert into public.templates (key, version, subject, kind, json_schema) values ('test.graph', 2, 'math', 'graph', '{"type":"object"}')$$, '23505', null, 'templates: a second active version of a key is rejected');
select lives_ok($$insert into public.templates (key, version, subject, kind, json_schema, is_active) values ('test.graph', 2, 'math', 'graph', '{"type":"object"}', false)$$, 'templates: an inactive new version is allowed');
-- Deactivate the old version first, then activate the new one (a single swap
-- statement can trip the unique index depending on row order).
select lives_ok($$update public.templates set is_active = false where key = 'test.graph' and version = 1; update public.templates set is_active = true where key = 'test.graph' and version = 2$$, 'templates: deactivate old, then activate new');
select is((select version from public.templates where key = 'test.graph' and is_active), 2, 'templates: version 2 is now the active one');

-- ---------------------------------------------------------------------------
-- Usage and the free-tier cap
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.usage_ledger (user_id, session_id, stage) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000', 'asr')$$, '23514', null, 'usage_ledger: asr rows need audio_seconds');
select throws_ok($$insert into public.usage_ledger (user_id, session_id, stage, audio_seconds) values ('bbbbbbbb-0000-0000-0000-000000000002', 'a2000000-0000-0000-0000-000000000000', 'asr', 1)$$, '23503', null, 'usage_ledger: user must own the session');

insert into public.usage_ledger (user_id, session_id, stage, audio_seconds) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2100000-0000-0000-0000-000000000000', 'asr', 4000);
select is((select usage_month from public.usage_ledger where session_id = 'a2100000-0000-0000-0000-000000000000'), '2026-10-01'::date, 'usage: a lecture started Oct 31 counts toward October');

insert into public.usage_ledger (user_id, session_id, stage, audio_seconds, usage_month) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000', 'asr', 17999, '2000-01-01');
select is((select usage_month from public.usage_ledger where audio_seconds = 17999), public.usage_month_of(now()), 'usage: caller-supplied usage_month is ignored');
select ok(public.can_start_session('aaaaaaaa-0000-0000-0000-000000000001'), 'cap: 4h59m59s used, can start');

insert into public.usage_ledger (user_id, session_id, stage, audio_seconds) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000', 'asr', 1);
insert into public.usage_ledger (user_id, session_id, stage, input_tokens, output_tokens, cost_usd) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000', 'generation', 1200, 300, 0.002);
select ok(not public.can_start_session('aaaaaaaa-0000-0000-0000-000000000001'), 'cap: exactly 5 hours used, cannot start');
select ok(public.can_start_session('bbbbbbbb-0000-0000-0000-000000000002'), 'cap: other users are unaffected');

-- ---------------------------------------------------------------------------
-- Deleting a lecture
-- ---------------------------------------------------------------------------
delete from public.lecture_sessions where id = 'a2000000-0000-0000-0000-000000000000';
select is((select count(*) from public.visuals where session_id = 'a2000000-0000-0000-0000-000000000000'), 0::bigint, 'deleting a lecture deletes its visuals');
select is((select count(*) from public.usage_ledger where user_id = 'aaaaaaaa-0000-0000-0000-000000000001' and session_id is null), 3::bigint, 'deleting a lecture keeps its usage rows');
select ok(not public.can_start_session('aaaaaaaa-0000-0000-0000-000000000001'), 'deleting a lecture does not give back free hours');

-- ---------------------------------------------------------------------------
-- Account deletion (DB-14): deleting the auth user removes everything
-- ---------------------------------------------------------------------------
delete from auth.users where id = 'aaaaaaaa-0000-0000-0000-000000000001';
select is(
  (select count(*) from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.classes where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.lecture_sessions where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.detection_events where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.visuals where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.lecture_notes where user_id = 'aaaaaaaa-0000-0000-0000-000000000001')
  + (select count(*) from public.usage_ledger where user_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  0::bigint, 'account deletion: no rows left for the user');
select is((select count(*) from public.lecture_sessions where user_id = 'bbbbbbbb-0000-0000-0000-000000000002'), 1::bigint, 'account deletion: other users untouched');

select * from finish();
rollback;
