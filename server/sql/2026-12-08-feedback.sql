-- Tester feedback and anonymous play counts (8 Dec 2026). Browsers may only add rows; nobody can read them back
-- except through the dashboard / service role. No names, emails or account ids are required: "anon" is a random
-- id made on the device, so we can tell "one player played 10 games" from "10 players played once".
create table if not exists public.shed_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  anon text not null check (length(anon) between 8 and 40),
  kind text not null check (kind in ('open','start','end','quit','share','feedback_prompt')),
  mode text check (mode is null or mode in ('solo','daily','online','tour')),
  platform text check (platform is null or platform in ('ios','web','android')),
  build text check (build is null or length(build) <= 20),
  n int check (n is null or n between -1 and 100000),
  data jsonb check (data is null or length(data::text) <= 500)
);
create index if not exists shed_events_at on public.shed_events (at);
alter table public.shed_events enable row level security;
revoke all on public.shed_events from anon, authenticated;
grant insert on public.shed_events to anon, authenticated;
drop policy if exists shed_events_add on public.shed_events;
create policy shed_events_add on public.shed_events for insert to anon, authenticated with check (true);

create table if not exists public.shed_feedback (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  anon text not null check (length(anon) between 8 and 40),
  rating smallint check (rating is null or rating between 1 and 5),
  body text check (body is null or length(body) <= 2000),
  email text check (email is null or length(email) <= 200),
  source text check (source is null or source in ('after_game','button')),
  platform text check (platform is null or platform in ('ios','web','android')),
  build text check (build is null or length(build) <= 20),
  context jsonb check (context is null or length(context::text) <= 1000)
);
create index if not exists shed_feedback_at on public.shed_feedback (at);
alter table public.shed_feedback enable row level security;
revoke all on public.shed_feedback from anon, authenticated;
grant insert on public.shed_feedback to anon, authenticated;
drop policy if exists shed_feedback_add on public.shed_feedback;
create policy shed_feedback_add on public.shed_feedback for insert to anon, authenticated with check (true);
