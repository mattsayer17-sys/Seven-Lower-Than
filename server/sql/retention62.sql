-- Requires crews61.sql. Existing builds use the unchanged crew RPC.
begin;
create table if not exists public.shed_alerts62 (
 player uuid primary key references public.shed_profiles(id) on delete cascade,
 deal boolean not null default false,
 rivals boolean not null default false,
 crew boolean not null default false,
 zone text not null default 'UTC',
 changed_at timestamptz not null default now(),
 last_sent timestamptz
);
alter table public.shed_alerts62 enable row level security;
revoke all on public.shed_alerts62 from public,anon,authenticated;
grant select,insert,update on public.shed_alerts62 to service_role;

-- Titles are frozen on first read after rollover. A departed member's private
-- identity disappears by cascade. The ledger keeps closed weeks from re-awarding.
create table if not exists public.shed_closed62 (
 crew uuid references public.shed_crews61(id) on delete cascade,
 monday date not null,
 primary key(crew,monday)
);
create table if not exists public.shed_crowns62 (
 crew uuid, monday date, player uuid, wins integer not null,
 primary key(crew,monday,player),
 foreign key(crew,monday) references public.shed_closed62 on delete cascade,
 foreign key(crew,player) references public.shed_members61 on delete cascade
);
alter table public.shed_closed62 enable row level security;
alter table public.shed_crowns62 enable row level security;
revoke all on public.shed_closed62,public.shed_crowns62 from public,anon,authenticated;

create or replace function public.shed_hall62() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 start_week date:=date_trunc('week',now() at time zone 'utc')::date;
begin
 if me is null then raise exception 'Sign in first'; end if;
 with weeks as (
   insert into public.shed_closed62(crew,monday)
   select m.crew,start_week-7*n from public.shed_members61 m cross join generate_series(1,12) n
   where m.player=me and m.joined is not null
   and not exists(select from public.shed_closed62 t where t.crew=m.crew and t.monday=start_week-7*n)
   on conflict do nothing returning crew,monday
 ), scores as (
   select w.crew,w.monday,m.player,count(*) as wins
   from weeks w join public.shed_members61 m using(crew)
   join public.shed_results r on r.user_id=m.player and r.finished_at>=m.joined and r.place=1
   and r.finished_at>=w.monday::timestamp at time zone 'utc'
   and r.finished_at<(w.monday+7)::timestamp at time zone 'utc'
   where exists(select from public.shed_members61 b join public.shed_results x
      on x.user_id=b.player and x.finished_at>=b.joined and x.code=r.code
      where b.crew=m.crew and b.player<>m.player)
   group by w.crew,w.monday,m.player
 ), ranked as (
   select *,rank() over(partition by crew,monday order by wins desc) as place from scores
 )
 insert into public.shed_crowns62(crew,monday,player,wins)
 select crew,monday,player,wins from ranked where place=1;
 return (
   select coalesce(jsonb_object_agg(crew,hall),'{}'::jsonb) from (
     select c.crew,jsonb_agg(jsonb_build_object('week',c.monday,'name',p.name,'me',c.player=me,'wins',c.wins)
       order by c.monday desc,p.name) as hall
     from public.shed_crowns62 c join public.shed_profiles p on p.id=c.player
     join public.shed_members61 m on m.crew=c.crew and m.player=me and m.joined is not null
     where c.monday>=start_week-84 and not exists(select from public.shed_blocks
       where (blocker,blocked) in ((me,c.player),(c.player,me)))
     group by c.crew
   ) rows_by_crew
 );
end $$;
revoke all on function public.shed_hall62() from public,anon;
grant execute on function public.shed_hall62() to authenticated;

-- Compute a single relevant reminder per consenting account. A rolling 24h
-- guard also prevents double sends when somebody travels across time zones.
create or replace function public.shed_claim62()
returns table(device text,kind text) language sql security definer set search_path='' as $$
 with clock as (
   select (now() at time zone 'utc')::date as today,
          date_trunc('week',now() at time zone 'utc') at time zone 'utc' as monday
 ), candidates as (
   select a.player,phone.token,
     case
       when a.rivals and mine.anon is not null and exists (
         select from public.shed_friends f join public.shed_daily_friends61 b
           on b.player=case when f.a=a.player then f.b else f.a end
         join public.shed_daily d on d.anon=b.board and d.day=c.today and (d.account_id=b.player or d.account_id is null)
         where a.player in(f.a,f.b) and f.accepted and d.res='win'
           and (mine.res<>'win' or mine.turns>d.turns) and d.at>greatest(mine.at,a.changed_at)
           and not exists(select from public.shed_blocks where (blocker,blocked) in ((a.player,b.player),(b.player,a.player)))
       ) then 'rival'
       when a.crew and extract(isodow from c.today)=7 and exists (
         select from public.shed_members61 m join public.shed_members61 b on b.crew=m.crew and b.player<>m.player
         where m.player=a.player and m.joined is not null and b.joined is not null
           and not exists(select from public.shed_blocks where (blocker,blocked) in ((a.player,b.player),(b.player,a.player)))
       ) then 'sunday'
       when a.crew and exists (
         -- Compare the same roster now and at the start of the last hour.
         -- Only opt-in accounts that have already won a game can drop.
         with roster as (
           select m.crew,m.player,m.joined from public.shed_members61 me
           join public.shed_members61 m on m.crew=me.crew
           where me.player=a.player and me.joined is not null and m.joined is not null
             and not exists(select from public.shed_blocks where (blocker,blocked)
               in ((a.player,m.player),(m.player,a.player)))
         ), wins as (
           select m.crew,m.player,count(*) as current_wins,
             count(*) filter(where r.finished_at<greatest(a.changed_at,now()-interval '1 hour')) as previous_wins
           from roster m join public.shed_results r on r.user_id=m.player
             and r.finished_at>=greatest(c.monday,m.joined) and r.place=1
           where exists(select from roster other join public.shed_results x
             on x.user_id=other.player and x.finished_at>=other.joined and x.code=r.code
             where other.crew=m.crew and other.player<>m.player)
           group by m.crew,m.player
         )
         select from wins mine_w join wins peer on peer.crew=mine_w.crew and peer.player<>mine_w.player
         where mine_w.player=a.player and mine_w.previous_wins>0 group by mine_w.crew
         having count(*) filter(where peer.current_wins>mine_w.current_wins)>
                count(*) filter(where peer.previous_wins>mine_w.previous_wins)
       ) then 'drop'
       when a.deal and extract(hour from now() at time zone z.name)>=18 and mine.anon is null
       and not exists(select from public.shed_daily d where d.day=c.today and d.account_id=a.player)
       then case when exists(select from public.shed_daily d where d.day=c.today-1 and
          (d.account_id=a.player or (d.account_id is null and d.anon=l.board))) then 'streak' else 'deal' end
     end as reason
   from public.shed_alerts62 a join pg_catalog.pg_timezone_names z on z.name=a.zone
   cross join clock c
   join lateral (select token from public.shed_push t where t.user_id=a.player and platform='ios'
     order by updated_at desc limit 1) phone on true
   left join public.shed_daily_friends61 l on l.player=a.player
   left join public.shed_daily mine on mine.anon=l.board and mine.day=c.today and (mine.account_id=a.player or mine.account_id is null)
   where (a.deal or a.rivals or a.crew) and extract(hour from now() at time zone z.name) between 9 and 20
   and (a.last_sent is null or a.last_sent<=now()-interval '24 hours')
 ), batch as (
   select * from candidates where reason is not null order by player limit 40
 )
 update public.shed_alerts62 a set last_sent=now() from batch b
 where a.player=b.player and (a.last_sent is null or a.last_sent<=now()-interval '24 hours')
 and (case b.reason when 'rival' then a.rivals when 'sunday' then a.crew when 'drop' then a.crew else a.deal end)
 returning b.token,b.reason;
$$;
revoke all on function public.shed_claim62() from public,anon,authenticated;
grant execute on function public.shed_claim62() to service_role;
commit;
