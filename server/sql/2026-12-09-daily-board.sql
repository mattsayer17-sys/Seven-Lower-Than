-- Daily deal leaderboard (9 Dec 2026). One counted result per device per day; browsers can add their own result and
-- read today's board through shed_daily_board(), never the raw rows. Ranked: wins first by fewest turns, then
-- "safe" (not last), then the Shiphead by fewest cards left.
create table if not exists public.shed_daily (
  day date not null,
  anon text not null check (length(anon) between 8 and 40),
  name text not null check (length(name) between 1 and 24),
  res text not null check (res in ('win','safe','mouse')),
  turns int not null check (turns between 1 and 3000),
  picked int not null default 0 check (picked between 0 and 2000),
  left_cards int not null default 0 check (left_cards between 0 and 60),
  at timestamptz not null default now(),
  primary key (day, anon)
);
alter table public.shed_daily enable row level security;
revoke all on public.shed_daily from anon, authenticated;
grant insert on public.shed_daily to anon, authenticated;
drop policy if exists shed_daily_add on public.shed_daily;
-- only today's (or yesterday's, for players near midnight) deal can be added
create policy shed_daily_add on public.shed_daily for insert to anon, authenticated
  with check (day between (now() at time zone 'utc')::date - 1 and (now() at time zone 'utc')::date);

create or replace function public.shed_daily_board(p_day date, p_anon text)
returns jsonb language sql stable security definer set search_path = public as $$
  with r as (
    select name, res, turns, left_cards, anon,
      row_number() over (order by (res = 'win') desc, case when res = 'win' then turns end asc nulls last,
        (res = 'safe') desc, left_cards asc, turns asc, at asc) as rank
    from shed_daily where day = p_day
  ), me as (select rank from r where anon = p_anon), n as (select count(*)::int as c from r)
  select jsonb_build_object(
    'players', (select c from n),
    'wins', (select count(*) from r where res = 'win'),
    'rank', (select rank from me),
    'better', case when (select c from n) > 1 and (select rank from me) is not null
      then round(100.0 * ((select c from n) - (select rank from me)) / ((select c from n) - 1)) else null end,
    'hist', coalesce((select jsonb_agg(jsonb_build_object('b', b, 'n', k) order by b) from (
      select least(width_bucket(turns, 0, 200, 10), 11) as b, count(*) as k from r where res = 'win' group by 1) h), '[]'::jsonb),
    'top', coalesce((select jsonb_agg(jsonb_build_object('rank', rank, 'name', name, 'res', res, 'turns', turns, 'left', left_cards, 'me', anon = p_anon) order by rank)
      from r where rank <= 10), '[]'::jsonb)
  );
$$;
revoke all on function public.shed_daily_board(date, text) from public;
grant execute on function public.shed_daily_board(date, text) to anon, authenticated;
