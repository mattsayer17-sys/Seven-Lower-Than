-- One relationship per unordered pair. Only the authenticated shed handler supplies p_uid.
create table public.shed_friends (
  a uuid references public.shed_profiles on delete cascade,
  b uuid references public.shed_profiles on delete cascade,
  sender uuid not null check (sender in (a,b)),
  accepted boolean not null default false,
  inviter uuid check (inviter in (a,b)),
  lobby text references public.shed_tables(code) on delete set null,
  expires timestamptz,
  primary key (a,b), check (a < b)
);
create index shed_friends_b on public.shed_friends(b);
create index shed_friends_lobby on public.shed_friends(lobby);
create table public.shed_presence (
  player uuid primary key references public.shed_profiles on delete cascade,
  hidden boolean not null default false,
  available boolean not null,
  seen timestamptz not null
);
alter table public.shed_presence enable row level security;
alter table public.shed_friends enable row level security;
revoke all on public.shed_presence,public.shed_friends from public,anon,authenticated;
grant select,insert,update,delete on public.shed_presence,public.shed_friends to service_role;

create function public.shed_unfriend_blocked() returns trigger
language plpgsql set search_path = public,pg_temp as $$
begin
  delete from shed_friends where a=least(new.blocker,new.blocked) and b=greatest(new.blocker,new.blocked);
  return new;
end $$;
revoke execute on function public.shed_unfriend_blocked() from public,anon,authenticated;
create trigger shed_block_friends after insert on public.shed_blocks
  for each row execute function public.shed_unfriend_blocked();

create function public.shed_social(p_uid uuid,p_action text,p_peer uuid,p_code text,p_available boolean)
returns jsonb language plpgsql set search_path = public,pg_temp as $$
declare
  lo uuid := least(p_uid,p_peer);
  hi uuid := greatest(p_uid,p_peer);
  cutoff timestamptz := now()-interval '24 seconds';
  invisible boolean;
  rel shed_friends;
  items jsonb;
  recent jsonb;
  unavailable constant jsonb := '{"error":"That player or table is unavailable."}';
begin
  if not exists(select from shed_profiles where id=p_uid and not bot) then
    return '{"items":[],"recent":[]}'::jsonb;
  end if;
  insert into shed_presence(player,seen,available,hidden)
    values(p_uid,now(),p_available,p_action='hide')
    on conflict(player) do update set seen=now(),available=p_available,
    hidden=case when p_action in ('hide','show') then p_action='hide' else shed_presence.hidden end
    returning hidden into invisible;
  if p_action='hide' then
    update shed_friends set lobby=null where (a=p_uid or b=p_uid) and lobby is not null;
  end if;
  if p_action='away' then
    update shed_presence set seen='-infinity' where player=p_uid;
    return '{}'::jsonb;
  end if;
  if p_action not in ('sync','list','show','hide','open') then
    if p_peer is null or p_peer=p_uid or
      not exists(select from shed_profiles where id=p_peer and not bot) or
      exists(select from shed_blocks where (blocker,blocked) in ((lo,hi),(hi,lo))) then return unavailable; end if;
    select * into rel from shed_friends where a=lo and b=hi for update;
    case p_action
      when 'request' then
        if not exists(select from shed_seats x join shed_seats y using(code)
          where x.user_id=p_uid and y.user_id=p_peer) and
          not exists(select from shed_results x join shed_results y using(code)
          where x.user_id=p_uid and y.user_id=p_peer) then return unavailable; end if;
        insert into shed_friends(a,b,sender) values(lo,hi,p_uid) on conflict do nothing;
      when 'accept' then
        update shed_friends set accepted=true where a=lo and b=hi and sender=p_peer;
      when 'remove' then
        delete from shed_friends where a=lo and b=hi;
      when 'invite' then
        if invisible or rel.accepted is not true or rel.expires>now() or
          not exists(select from shed_presence where player=p_peer and available and not hidden and seen>cutoff) or
          not exists(select from shed_tables t where t.code=p_code and host=p_uid and status='lobby'
            and exists(select from shed_seats where code=t.code and user_id=p_uid)
            and not exists(select from shed_seats where code=t.code and user_id=p_peer)
            and (select count(*) from shed_seats where code=t.code)<max_players)
          then return unavailable; end if;
        update shed_friends set inviter=p_uid,lobby=p_code,expires=now()+interval '60 seconds' where a=lo and b=hi;
      when 'decline' then
        update shed_friends set lobby=null where a=lo and b=hi and inviter=p_peer and lobby=p_code;
      else return unavailable;
    end case;
  end if;

  with pairs as (
    select *,case when a=p_uid then b else a end peer from shed_friends where a=p_uid or b=p_uid
  ), details as (
    select f.*,p.name,
      case when accepted and not s.hidden and s.seen>cutoff then
        case when s.available then 'Online' else 'At a table' end else 'Offline' end presence,
      case when accepted and not invisible and not s.hidden and s.seen>cutoff and expires>now()
        and (inviter=p_uid and s.available or inviter=peer and p_available)
        and exists(select from shed_tables t where t.code=lobby and status='lobby' and host=inviter
          and not exists(select from shed_seats where code=t.code and user_id in (a,b) and user_id<>inviter)
          and (select count(*) from shed_seats where code=t.code)<max_players)
        then lobby end live
    from pairs f join shed_profiles p on p.id=peer left join shed_presence s on s.player=peer
    where not exists(select from shed_blocks where (blocker,blocked) in ((p_uid,peer),(peer,p_uid)))
  )
  select jsonb_agg(jsonb_build_object('id',peer,'name',name,'state',
    case when accepted then presence when sender=p_uid then 'Requested' else 'Request' end,
    'invite',case when inviter=peer then live end,'sent',inviter=p_uid and live is not null,
    'seconds',case when live is not null then ceil(extract(epoch from expires-now())) end)
    order by live nulls last,presence='Online' desc,name) into items from details;
  if p_action='list' then
    select jsonb_agg(x) into recent from (
      select p.id,p.name from shed_results r join shed_results o using(code)
      join shed_profiles p on p.id=o.user_id
      where r.user_id=p_uid and p.id<>p_uid and not p.bot
        and not exists(select from shed_friends where a=least(p_uid,p.id) and b=greatest(p_uid,p.id))
        and not exists(select from shed_blocks where (blocker,blocked) in ((p_uid,p.id),(p.id,p_uid)))
      group by p.id order by max(r.finished_at) desc limit 10
    ) x;
  end if;
  return jsonb_build_object('hidden',invisible,'items',coalesce(items,'[]'),'recent',coalesce(recent,'[]'));
end $$;
revoke execute on function public.shed_social(uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.shed_social(uuid,text,uuid,text,boolean) to service_role;
