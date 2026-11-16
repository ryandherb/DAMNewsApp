-- Favorites: a student can star a saved visual to keep it in their class's
-- Favorites list. Everything else about a visual stays backend-only.

alter table public.visuals
  add column is_favorite boolean not null default false;

-- Lets a class's Favorites load without scanning every visual.
create index visuals_user_favorite_idx
  on public.visuals (user_id)
  where is_favorite;

-- Signed-in users may update their own visuals, but only the is_favorite
-- column (same pattern as lecture_sessions.title). Payload, title and the
-- rest still change only through the backend (service_role).
create policy "visuals: favorite own"
  on public.visuals for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke update on public.visuals from authenticated;
grant update (is_favorite) on public.visuals to authenticated;
