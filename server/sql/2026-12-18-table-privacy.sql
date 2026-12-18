-- Keep invitation previews in the authenticated edge handler (peek).
-- The app reads tables directly only once seated. Seat RLS already limits
-- the subquery below to the viewer's own tables, including rematch history.
set local lock_timeout = '3s';
alter policy "tables readable by signed in" on public.shed_tables
  using (public.shed_is_seated(code));
alter policy "profiles readable by signed in" on public.shed_profiles
  using (id = (select auth.uid()) or exists (
    select 1 from public.shed_seats s
    where s.user_id = shed_profiles.id and public.shed_is_seated(s.code)
  ));

-- Trigger execution does not require a client RPC grant. Keep the daily
-- leaderboard and seat check accessible to their existing intended callers.
revoke execute on function public.shed_notify_game_finished() from public, anon, authenticated;
revoke maintain on table public.shed_blocks, public.shed_chat, public.shed_games,
  public.shed_hits, public.shed_profiles, public.shed_push, public.shed_reports,
  public.shed_results, public.shed_seats, public.shed_tables, public.shed_views
  from authenticated;
