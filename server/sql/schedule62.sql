-- Replace PUBLIC_ANON_JWT with the project's public legacy anon JWT at deployment.
-- Each dispatch has a single-use, two-minute ticket. No service key in cron.
create table public.shed_ticks62 (
 ticket uuid primary key default gen_random_uuid(),
 expires timestamptz not null default now()+interval '2 minutes'
);
alter table public.shed_ticks62 enable row level security;
revoke all on public.shed_ticks62 from public,anon,authenticated;
grant select,delete on public.shed_ticks62 to service_role;
select cron.schedule('shed-reminders-62','*/15 * * * *',$job$
 delete from public.shed_ticks62 where expires<=now();
 with tick as (
   insert into public.shed_ticks62(expires)
   select now()+interval '2 minutes' where exists(
     select from public.shed_alerts62 where deal or rivals or crew
   ) returning ticket
 )
 select net.http_post(
   url:='https://fmgyzabdkityfyakmqhg.supabase.co/functions/v1/shed?job=reminders62',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer PUBLIC_ANON_JWT',
     'x-shed-ticket',ticket::text),
   body:='{}'::jsonb,timeout_milliseconds:=25000
 ) from tick;
$job$);
