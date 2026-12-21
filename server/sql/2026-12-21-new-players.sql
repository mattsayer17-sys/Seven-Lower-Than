-- Players volunteer for ten minutes. No directory of strangers is exposed.
alter table public.shed_presence
  add column looking_until timestamptz,
  add column asked_at timestamptz,
  add column invited_by uuid references public.shed_profiles on delete set null,
  add column invited_to text references public.shed_tables(code) on delete set null,
  add column invited_until timestamptz;
create index shed_presence_invited_by on public.shed_presence(invited_by);
create index shed_presence_invited_to on public.shed_presence(invited_to);
create index shed_presence_looking on public.shed_presence(looking_until) where looking_until is not null;

alter function public.shed_social(uuid,text,uuid,text,boolean) rename to shed_social_friends;
create function public.shed_social(p_uid uuid,p_action text,p_peer uuid,p_code text,p_available boolean)
returns jsonb language plpgsql set search_path = public,pg_temp as $$
declare
  result jsonb;
  me shed_presence;
  candidate uuid;
  invitation jsonb;
  cutoff timestamptz := now()-interval '24 seconds';
begin
  result := shed_social_friends(p_uid,case when p_action in ('look','stop','match') then 'sync' else p_action end,p_peer,p_code,p_available);
  if result ? 'error' then return result; end if;
  select * into me from shed_presence where player=p_uid;
  if not found then return result; end if;
  if p_action='look' and not me.hidden and p_available then
    update shed_presence set looking_until=now()+interval '10 minutes' where player=p_uid;
  elsif p_action in ('stop','hide','away') or not p_available then
    update shed_presence set looking_until=null, invited_to=null where player=p_uid and (looking_until is not null or invited_to is not null);
  elsif p_action='decline' and me.invited_by=p_peer and me.invited_to=p_code then
    update shed_presence set invited_to=null where player=p_uid;
  end if;
  if p_action='match' then
    if me.hidden or me.asked_at>now()-interval '60 seconds' or not exists(
      select from shed_tables t where t.host=p_uid and t.status='lobby' and t.code=p_code
      and exists(select from shed_seats where code=t.code and user_id=p_uid)
      and (select count(*) from shed_seats where code=t.code)<t.max_players)
      then return '{"error":"Check your table or wait a minute before asking again."}'::jsonb; end if;
    select s.player into candidate from shed_presence s
      where s.player<>p_uid and s.looking_until>now() and s.seen>cutoff and not s.hidden and s.available
      and (s.invited_until is null or s.invited_until<=now())
      and (s.invited_by is distinct from p_uid or s.invited_until<now()-interval '10 minutes')
      and not exists(select from shed_blocks where (blocker,blocked) in ((p_uid,s.player),(s.player,p_uid)))
      and not exists(select from shed_friends where a=least(p_uid,s.player) and b=greatest(p_uid,s.player))
      and not exists(select from shed_seats where user_id=s.player and code=p_code)
      order by s.invited_until nulls first,s.looking_until limit 1 for update skip locked;
    if candidate is null then return '{"error":"Nobody is looking right now. Try again soon or share a link."}'::jsonb; end if;
    update shed_presence set asked_at=now() where player=p_uid;
    update shed_presence set invited_by=p_uid,invited_to=p_code,invited_until=now()+interval '60 seconds' where player=candidate;
  end if;
  select * into me from shed_presence where player=p_uid;
  result := result || jsonb_build_object('looking',coalesce(me.looking_until>now(),false),'ready',true);
  if me.looking_until>now() and me.invited_until>now() and me.invited_to is not null then
    select jsonb_build_object('id',p.id,'name',p.name,'invite',t.code,'stranger',true,
      'format',coalesce(t.rules->>'format','house'),
      'seconds',ceil(extract(epoch from least(me.invited_until,me.looking_until)-now())))
      into invitation from shed_profiles p join shed_presence s on s.player=p.id
      join shed_tables t on t.host=p.id where p.id=me.invited_by and t.code=me.invited_to
      and s.seen>cutoff and not s.hidden and t.status='lobby'
      and not exists(select from shed_blocks where (blocker,blocked) in ((p_uid,p.id),(p.id,p_uid)))
      and not exists(select from shed_seats where code=t.code and user_id=p_uid)
      and (select count(*) from shed_seats where code=t.code)<t.max_players;
    if invitation is not null then
      result := jsonb_set(result,'{items}',jsonb_build_array(invitation)||(result->'items'));
    end if;
  end if;
  return result;
end $$;
revoke execute on function public.shed_social(uuid,text,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.shed_social(uuid,text,uuid,text,boolean) to service_role;
