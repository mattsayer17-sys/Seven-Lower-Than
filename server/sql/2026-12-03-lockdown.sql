-- Defence in depth (3 Dec 2026). Row level security already refuses every browser write, because no table has a write
-- policy. This also takes away the write grants themselves, so a policy added by mistake later can't open a hole.
-- Every write goes through the edge function (service role). Browsers keep only the reads they need.
do $$
declare t text;
begin
  foreach t in array array['shed_profiles','shed_tables','shed_seats','shed_games','shed_views','shed_chat','shed_results',
                           'shed_blocks','shed_reports','shed_hits','shed_push'] loop
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
  end loop;
end $$;
-- Tables no browser ever reads
revoke select on public.shed_games, public.shed_hits, public.shed_push, public.shed_reports from authenticated;
-- Blocks are written by the server now; the browser only reads its own (the chat policy uses them)
drop policy if exists "own blocks" on public.shed_blocks;
create policy "own blocks readable" on public.shed_blocks for select to authenticated using (blocker = (select auth.uid()));
-- New tables made later start with no browser access unless a migration grants it
alter default privileges in schema public revoke insert, update, delete, truncate on tables from anon, authenticated;
