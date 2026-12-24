-- Private crews and optional friends-only Daily Deal comparison.
begin;
create table if not exists public.shed_crews61 (
 id uuid primary key default gen_random_uuid(),
 captain uuid not null references public.shed_profiles(id) on delete cascade,
 title text not null check (title ~ '^[A-Za-z0-9 ]{2,16}$'),
 unique(captain,title)
);
create table if not exists public.shed_members61 (
 crew uuid references public.shed_crews61 on delete cascade,
 player uuid references public.shed_profiles(id) on delete cascade,
 joined timestamptz,
 primary key(crew,player)
);
create table if not exists public.shed_daily_friends61 (
 player uuid primary key references public.shed_profiles(id) on delete cascade,
 board text unique not null check(board ~ '^[0-9a-f]{32}$')
);
alter table public.shed_crews61 enable row level security;
alter table public.shed_members61 enable row level security;
alter table public.shed_daily_friends61 enable row level security;
revoke all on public.shed_crews61,public.shed_members61,public.shed_daily_friends61 from public,anon,authenticated;

-- Losing captain friendship also revokes pending invitations and membership.
create or replace function public.shed_drop_member61() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.shed_members61 m using public.shed_crews61 c where m.crew=c.id
 and (c.captain,m.player) in ((old.a,old.b),(old.b,old.a));
 return old;
end $$;
revoke execute on function public.shed_drop_member61() from public,anon,authenticated;
drop trigger if exists shed_drop_member61 on public.shed_friends;
create trigger shed_drop_member61 after delete on public.shed_friends for each row execute function public.shed_drop_member61();

create or replace function public.shed_crew61(p_action text default 'list',p_crew uuid default null,p_peer uuid default null,p_value text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 cap uuid;
 cid uuid;
 today date:=(now() at time zone 'utc')::date;
 monday date:=date_trunc('week',today::timestamp)::date;
begin
 if me is null or not exists(select from public.shed_profiles where id=me and not bot) then
   return '{"error":"Play online first to set up your player."}'::jsonb;
 end if;
 if p_action='create' then
   perform 1 from public.shed_profiles where id=me for update;
   if (select count(*) from public.shed_crews61 where captain=me)>=5 then return '{"error":"You can captain five crews."}'::jsonb; end if;
   insert into public.shed_crews61(captain,title) values(me,trim(p_value)) returning id into cid;
   insert into public.shed_members61 values(cid,me,now());
 elsif p_action='share' then
   insert into public.shed_daily_friends61 values(me,p_value) on conflict(player) do update set board=excluded.board;
 elsif p_action='hide' then
   delete from public.shed_daily_friends61 where player=me;
 elsif p_action <> 'list' then
   select captain into cap from public.shed_crews61 where id=p_crew for update;
   if p_action='invite' and cap=me and me<>p_peer then
     perform 1 from public.shed_friends where a=least(me,p_peer) and b=greatest(me,p_peer) and accepted for share;
     if not found or (select count(*) from public.shed_members61 where crew=p_crew)>=12 then return '{"error":"Friend unavailable or crew full."}'::jsonb; end if;
     insert into public.shed_members61 values(p_crew,p_peer,null) on conflict do nothing;
   elsif p_action='accept' then
     update public.shed_members61 set joined=now() where crew=p_crew and player=me and joined is null;
   elsif p_action='leave' and me<>cap then
     delete from public.shed_members61 where crew=p_crew and player=me;
   elsif p_action='remove' and me=cap and p_peer<>me then
     delete from public.shed_members61 where crew=p_crew and player=p_peer;
   elsif p_action='close' and me=cap then
     delete from public.shed_crews61 where id=p_crew;
   else raise exception 'Unavailable'; end if;
 end if;
 return (
 with friends as (
   select p.id,p.name from public.shed_friends f join public.shed_profiles p on p.id=case when f.a=me then f.b else f.a end
   where me in (f.a,f.b) and f.accepted
 ), mine as (
   select c.*,m.joined,p.name from public.shed_crews61 c join public.shed_members61 m on m.crew=c.id and m.player=me
   join public.shed_profiles p on p.id=c.captain
 ), roster as (
   select m.*,p.name from mine c join public.shed_members61 m on m.crew=c.id join public.shed_profiles p on p.id=m.player
   where c.joined is not null and (m.joined is not null or c.captain=me)
   and not exists(select from public.shed_blocks where (blocker,blocked) in ((me,m.player),(m.player,me)))
 ), games as (
   select m.crew,m.player,r.code,r.place,r.players,r.finished_at from roster m
   join public.shed_results r on r.user_id=m.player and r.finished_at>=m.joined
 ), scores as (
   select g.crew,g.player,count(*) as played,count(*) filter(where place=1) as wins,
    count(*) filter(where finished_at>=monday::timestamp at time zone 'utc') as played_week,
    count(*) filter(where place=1 and finished_at>=monday::timestamp at time zone 'utc') as wins_week
   from games g where exists(select from games x where x.crew=g.crew and x.player<>g.player and x.code=g.code)
   group by g.crew,g.player
 )
 select jsonb_build_object(
   'sharing',exists(select from public.shed_daily_friends61 where player=me),
   'friends',coalesce((select jsonb_agg(f) from friends f),'[]'),
   'daily',coalesce((select jsonb_agg(jsonb_build_object('key',p.id,'name',p.name,'me',p.id=me,'day',d.day,'res',d.res,'turns',d.turns,'left',d.left_cards))
     from public.shed_daily_friends61 l join public.shed_profiles p on p.id=l.player join public.shed_daily d on d.anon=l.board and (d.account_id=l.player or d.account_id is null)
     where d.day between least(today-1,monday) and today and (p.id=me or p.id in (select id from friends))),'[]'),
   'today',today,'monday',monday,
   'crews',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.title,'owner',c.captain=me,'host',c.name,'pending',c.joined is null,
     'members',coalesce((select jsonb_agg(jsonb_build_object('name',m.name,'me',m.player=me,'id',f.id,'pending',m.joined is null,
       'wins',coalesce(s.wins,0),'played',coalesce(s.played,0),'week',coalesce(s.wins_week,0),'games',coalesce(s.played_week,0)))
       from roster m left join friends f on f.id=m.player left join scores s on s.player=m.player and s.crew=m.crew where m.crew=c.id),'[]'))
     order by c.joined nulls first,c.title) from mine c),'[]'))
 );
exception when unique_violation then return '{"error":"Already in use. Try another name or profile."}'::jsonb;
end $$;
revoke execute on function public.shed_crew61(text,uuid,uuid,text) from public,anon;
grant execute on function public.shed_crew61(text,uuid,uuid,text) to authenticated;
commit;

