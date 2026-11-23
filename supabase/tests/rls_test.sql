-- DB-12 (TEC-42): row-level security and permissions.
-- Run with: npx supabase test db
-- Everything runs in one transaction and is rolled back.

begin;
create extension if not exists pgtap with schema extensions;

select plan(39);

-- Act as a signed-in user for the statements that follow (until `reset role`).
create function pg_temp.login_as(uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixture (as postgres, standing in for the backend / service_role):
-- users A and B, each with a class, session, detection event, visual,
-- lecture notes and usage. One shared template.
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local');

insert into public.classes (id, user_id, name, subject) values
  ('a1000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'M 408C', 'math'),
  ('b1000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'ECO 304K', 'econ');

insert into public.lecture_sessions (id, user_id, class_id, title, consent_ack_at) values
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000', 'A lecture', now()),
  ('b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'b1000000-0000-0000-0000-000000000000', 'B lecture', now());

insert into public.detection_events (id, session_id, user_id, start_ms, end_ms) values
  ('a3000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 1000),
  ('b3000000-0000-0000-0000-000000000000', 'b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 0, 1000);

insert into public.templates (id, key, version, subject, kind, json_schema) values
  ('c0000000-0000-0000-0000-000000000000', 'test.graph', 1, 'math', 'graph', '{"type":"object"}');

insert into public.visuals (id, session_id, user_id, detection_event_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values
  ('a4000000-0000-0000-0000-000000000000', 'a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'a3000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'static', 'A graph', '{}', 0.9, 0, 1000),
  ('b4000000-0000-0000-0000-000000000000', 'b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'b3000000-0000-0000-0000-000000000000', 'c0000000-0000-0000-0000-000000000000', 'static', 'B graph', '{}', 0.9, 0, 1000);

insert into public.lecture_notes (session_id, user_id, content) values
  ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'A notes'),
  ('b2000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'B notes');

insert into public.usage_ledger (user_id, session_id, stage, audio_seconds, cost_usd) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a2000000-0000-0000-0000-000000000000', 'asr', 600, 0.01),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b2000000-0000-0000-0000-000000000000', 'asr', 900, 0.02);

-- ---------------------------------------------------------------------------
-- Reading: user A sees only A's rows
-- ---------------------------------------------------------------------------
select pg_temp.login_as('aaaaaaaa-0000-0000-0000-000000000001');

select results_eq('select id from public.profiles', $$values ('aaaaaaaa-0000-0000-0000-000000000001'::uuid)$$, 'profiles: A sees only own');
select results_eq('select id from public.classes', $$values ('a1000000-0000-0000-0000-000000000000'::uuid)$$, 'classes: A sees only own');
select results_eq('select id from public.lecture_sessions', $$values ('a2000000-0000-0000-0000-000000000000'::uuid)$$, 'lecture_sessions: A sees only own');
select results_eq('select id from public.detection_events', $$values ('a3000000-0000-0000-0000-000000000000'::uuid)$$, 'detection_events: A sees only own');
select results_eq('select id from public.visuals', $$values ('a4000000-0000-0000-0000-000000000000'::uuid)$$, 'visuals: A sees only own');
select results_eq('select session_id from public.lecture_notes', $$values ('a2000000-0000-0000-0000-000000000000'::uuid)$$, 'lecture_notes: A sees only own');
select is_empty('select id from public.usage_ledger', 'usage_ledger: hidden from students (cost data)');
-- 4 seeded templates (20261113220000_seed_templates.sql) + test.graph
select is((select count(*) from public.templates), 5::bigint, 'templates: readable by signed-in users');
select results_eq('select used_seconds, limit_seconds from public.my_free_tier_usage()', $$values (600::bigint, 18000)$$, 'my_free_tier_usage: A sees own hours only');

-- ---------------------------------------------------------------------------
-- Writing as user A: allowed
-- ---------------------------------------------------------------------------
select lives_ok($$insert into public.classes (user_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001', 'New class')$$, 'classes: A can create own class');
select lives_ok($$update public.lecture_sessions set title = 'Renamed' where id = 'a2000000-0000-0000-0000-000000000000'$$, 'lecture_sessions: A can rename own session');
select is((select title from public.lecture_sessions where id = 'a2000000-0000-0000-0000-000000000000'), 'Renamed', 'lecture_sessions: rename took effect');
select lives_ok($$update public.profiles set display_name = 'Ada' where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$, 'profiles: A can update own profile');

-- ---------------------------------------------------------------------------
-- Writing as user A: blocked
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.classes (user_id, name) values ('bbbbbbbb-0000-0000-0000-000000000002', 'x')$$, '42501', null, 'classes: A cannot create a class for B');
select is_empty($$delete from public.classes where id = 'b1000000-0000-0000-0000-000000000000' returning id$$, 'classes: A cannot delete B''s class');
select is_empty($$update public.profiles set display_name = 'x' where id = 'bbbbbbbb-0000-0000-0000-000000000002' returning id$$, 'profiles: A cannot update B''s profile');
select throws_ok($$insert into public.profiles (id) values (gen_random_uuid())$$, '42501', null, 'profiles: only the signup trigger creates profiles');

select throws_ok($$insert into public.lecture_sessions (user_id, class_id, consent_ack_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000000', now())$$, '42501', null, 'lecture_sessions: students cannot create sessions (backend only)');
select throws_ok($$update public.lecture_sessions set status = 'complete' where id = 'a2000000-0000-0000-0000-000000000000'$$, '42501', null, 'lecture_sessions: students cannot change status');
select is_empty($$update public.lecture_sessions set title = 'x' where id = 'b2000000-0000-0000-0000-000000000000' returning id$$, 'lecture_sessions: A cannot rename B''s session');

select throws_ok($$insert into public.detection_events (session_id, user_id, start_ms, end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 1)$$, '42501', null, 'detection_events: backend only');
select throws_ok($$insert into public.visuals (session_id, user_id, template_id, mode, title, payload, confidence, source_start_ms, source_end_ms) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000000', 'static', 'x', '{}', 0.5, 0, 1)$$, '42501', null, 'visuals: backend only (insert)');
-- Students may only change is_favorite (20261116180000_visual_favorites.sql).
select throws_ok($$update public.visuals set payload = '{"x":1}', title = 'Hacked' where id = 'a4000000-0000-0000-0000-000000000000'$$, '42501', null, 'visuals: backend only (update content)');
select lives_ok($$update public.visuals set is_favorite = true where id = 'a4000000-0000-0000-0000-000000000000'$$, 'visuals: A can favorite own visual');
select is((select is_favorite from public.visuals where id = 'a4000000-0000-0000-0000-000000000000'), true, 'visuals: favorite took effect');
select is_empty($$update public.visuals set is_favorite = true where id = 'b4000000-0000-0000-0000-000000000000' returning id$$, 'visuals: A cannot favorite B''s visual');
select is_empty($$delete from public.visuals where id = 'a4000000-0000-0000-0000-000000000000' returning id$$, 'visuals: backend only (delete)');
select throws_ok($$insert into public.lecture_notes (session_id, user_id, content) values ('a2000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'x')$$, '42501', null, 'lecture_notes: backend only (insert)');
select is_empty($$update public.lecture_notes set content = 'x' where session_id = 'a2000000-0000-0000-0000-000000000000' returning session_id$$, 'lecture_notes: backend only (update)');
select throws_ok($$insert into public.usage_ledger (user_id, stage, audio_seconds) values ('aaaaaaaa-0000-0000-0000-000000000001', 'asr', 0)$$, '42501', null, 'usage_ledger: backend only');
select throws_ok($$insert into public.templates (key, version, subject, kind, json_schema) values ('x.y', 1, 'math', 'graph', '{}')$$, '42501', null, 'templates: not writable by students');
select throws_ok($$select public.can_start_session('aaaaaaaa-0000-0000-0000-000000000001')$$, '42501', null, 'can_start_session: backend only');
select throws_ok($$select * from public.monthly_usage$$, '42501', null, 'monthly_usage: backend only');

-- ---------------------------------------------------------------------------
-- User B sees only B's rows
-- ---------------------------------------------------------------------------
select pg_temp.login_as('bbbbbbbb-0000-0000-0000-000000000002');

select results_eq('select id from public.visuals', $$values ('b4000000-0000-0000-0000-000000000000'::uuid)$$, 'visuals: B sees only own');
select results_eq('select used_seconds from public.my_free_tier_usage()', $$values (900::bigint)$$, 'my_free_tier_usage: B sees own hours only');

-- ---------------------------------------------------------------------------
-- Not signed in (anon key): sees nothing
-- ---------------------------------------------------------------------------
reset role;
set local role anon;

select is_empty('select id from public.classes', 'anon: no classes');
select is_empty('select id from public.visuals', 'anon: no visuals');
select is_empty('select id from public.templates', 'anon: no templates');
select throws_ok('select * from public.my_free_tier_usage()', '42501', null, 'anon: cannot call my_free_tier_usage');

reset role;
select * from finish();
rollback;
