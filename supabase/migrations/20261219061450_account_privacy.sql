-- New clients authenticate writes when a session exists. Never accept an
-- owner from a client. Pre-update and offline guest records have no owner.
set local lock_timeout = '3s';

create table public.shed_apple_grants (
  user_id uuid primary key references auth.users(id) on delete cascade,
  sealed text not null check(length(sealed) between 40 and 12000)
);
alter table public.shed_apple_grants enable row level security;
revoke all on public.shed_apple_grants from public, anon, authenticated;
grant select,insert,update,delete on public.shed_apple_grants to service_role;

create function public.shed_record_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.account_id := auth.uid();
  return new;
end;
$$;
revoke all on function public.shed_record_owner() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['shed_daily','shed_events','shed_feedback'] loop
    execute format('alter table public.%I add column account_id uuid references auth.users(id) on delete cascade',t);
    execute format('create index on public.%I(account_id)', t);
    execute format('create index on public.%I(anon) where account_id is null',t);
    execute format('create trigger record_owner before insert on public.%I for each row execute function public.shed_record_owner()', t);
  end loop;
end;
$$;

-- The caller possesses the random, non-public installation or board keys.
-- Only rows with no account can be affected. Never accept email, display
-- name, ordinal profile IDs or a caller-specified account. Return no counts.
-- On sign-in, bind prior guest rows to the verified account for deletion on
-- any device. Guest-only deletion works without creating a new account.
create function public.shed_local_records(p_install text, p_boards text[], p_action text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  keys text[];
  source text := coalesce(nullif(current_setting('request.headers',true),'')::jsonb->>'x-real-ip','local');
begin
  if p_install is null or p_install !~ '^(a[0-9a-z]{14,18}|[0-9a-f]{32})$'
     or p_boards is null or cardinality(p_boards)>128
     or exists(select 1 from unnest(p_boards) k where k is null or k !~ '^[0-9a-f]{32}$')
     or p_action is null or p_action not in ('bind','erase_guest') then
    return false;
  end if;
  if not public.shed_hit('local:' || coalesce(owner_id::text,md5(source)), 30, 60) then return false; end if;
  keys := array_append(p_boards,p_install);
  if p_action='bind' and owner_id is not null then
    update public.shed_events set account_id=owner_id where account_id is null and anon=p_install;
    update public.shed_feedback set account_id=owner_id where account_id is null and anon=p_install;
    update public.shed_daily set account_id=owner_id where account_id is null and anon=any(keys);
  elsif p_action='erase_guest' and owner_id is null then
    delete from public.shed_events where account_id is null and anon=p_install;
    delete from public.shed_feedback where account_id is null and anon=p_install;
    delete from public.shed_daily where account_id is null and anon=any(keys);
  else
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.shed_local_records(text,text[],text) from public, anon, authenticated;
grant execute on function public.shed_local_records(text,text[],text) to anon, authenticated;
