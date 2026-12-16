-- Apply before deploying the matching shed function. Only the trusted server
-- passes the engine state and the privacy-filtered view for each seat.
begin;
create or replace function public.shed_finish_game(
  p_code text, p_prev integer, p_state jsonb, p_views jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  n integer := jsonb_array_length(p_state->'seats');
  saved integer;
begin
  if p_state->>'phase' is distinct from 'over' or n is null or n not between 2 and 5
    or jsonb_array_length(p_views) is distinct from n then
    raise exception 'Invalid game finish';
  end if;
  update public.shed_games set state=p_state, version=p_prev+1, updated_at=now()
    where code=p_code and version=p_prev and state->>'phase'<>'over'
    and state->'seats'=p_state->'seats';
  if not found then return false; end if;

  if (p_state->>'stalemate')::boolean then
    if p_state->'finished' is distinct from '[]'::jsonb then raise exception 'Unexpected places'; end if;
  else
    insert into public.shed_results (code,user_id,place,players)
      select p_code,(p_state->'seats'->>(seat::integer))::uuid,position_no,n
      from jsonb_array_elements_text(p_state->'finished') with ordinality as t(seat,position_no)
      where seat::integer between 0 and n-1;
    get diagnostics saved = row_count;
    if saved<>n then raise exception 'Incomplete result'; end if;
  end if;

  update public.shed_views v set view=p_views->i,version=p_prev+1
    from generate_series(0,n-1) as seats(i)
    where v.code=p_code and v.user_id=(p_state->'seats'->>i)::uuid
    and (p_views->i->>'me')::integer=i and p_views->i->'finished'=p_state->'finished';
  get diagnostics saved = row_count;
  if saved<>n then raise exception 'Incomplete views'; end if;
  update public.shed_tables set status='over' where code=p_code and status='playing';
  if not found then raise exception 'Table closed'; end if;
  return true;
end $$;
revoke all on function public.shed_finish_game(text,integer,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.shed_finish_game(text,integer,jsonb,jsonb) to service_role;
commit;
