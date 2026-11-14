-- DB-18 (TEC-45): align visuals with the pipeline contract (GitHub issue #59).

-- 1. visuals.title
-- Every InformationDecision carries a title, and the orchestrator's
-- currentVisuals needs it (src/features/pipeline/information/types.ts:
-- z.string().trim().min(1).max(80)). Same rules here: trimmed, 1-80 characters.
-- Assumes the table has no rows yet (nothing writes visuals before the
-- Generation Agent exists). If it does, this migration fails rather than
-- inventing titles for old rows.
alter table public.visuals
  add column title text not null
    constraint visuals_title_check
      check (title = btrim(title) and char_length(title) between 1 and 80);

-- 2. One active version per template key
-- The pipeline names templates by key ("econ.graph"); visuals.template_id
-- points at one version row. This keeps "the active econ.graph" to exactly
-- one row when the backend resolves a key:
--   select id from public.templates where key = $1 and is_active;
-- To change a template, in one new migration: insert version 2 with
-- is_active = false, deactivate version 1, then activate version 2, as
-- separate statements in that order (a single swap statement can trip this
-- index depending on row order).
create unique index templates_one_active_per_key
  on public.templates (key)
  where is_active;
