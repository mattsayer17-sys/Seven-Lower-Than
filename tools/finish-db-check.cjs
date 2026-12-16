// Run from the repository root with @electric-sql/pglite 0.6.3 on NODE_PATH.
// Uses an empty in-memory database. No network or production credentials.
const {PGlite}=require('@electric-sql/pglite'), fs=require('fs');
(async()=>{
const db=new PGlite();
await db.exec("create role anon;create role authenticated;create role service_role;create table shed_games(code text primary key,state jsonb,version int,updated_at timestamptz);create table shed_tables(code text primary key,status text);create table shed_results(code text,user_id uuid,place int,players int,primary key(code,user_id));create table shed_views(code text,user_id uuid,version int, view jsonb, primary key(code,user_id))");
await db.exec(fs.readFileSync('server/sql/2026-12-16-finish-game.sql','utf8'));
await db.exec(`
-- Disposable database only. Run after the migration in an empty test schema.
begin;
insert into public.shed_games(code,state,version) values
 ('QA25','{"phase":"play","seats":["00000000-0000-0000-0000-000000000001","00000000-0000-0000-0000-000000000002"]}',5);
insert into public.shed_tables(code,status) values('QA25','playing');
insert into public.shed_views(code,user_id,version) select 'QA25',value::uuid,5 from public.shed_games,jsonb_array_elements_text(state->'seats') where code='QA25';
do $$
declare
 g jsonb := (select state from public.shed_games where code='QA25') || '{"phase":"over","finished":[1,0],"winner":1,"loser":0,"stalemate":false}'::jsonb;
 v jsonb := '[{"me":0,"finished":[1,0]},{"me":1,"finished":[1,0]}]';
begin
 if has_function_privilege('anon','public.shed_finish_game(text,integer,jsonb,jsonb)','execute')
 or has_function_privilege('authenticated','public.shed_finish_game(text,integer,jsonb,jsonb)','execute')
 then raise exception 'unexpected permission'; end if;
 begin
   perform public.shed_finish_game('QA25',5,g,jsonb_set(v,'{1,me}','0'));
   raise exception 'expected bad projection';
 exception when others then
   if sqlerrm<>'Incomplete views' then raise; end if;
 end;
 assert not exists(select 1 from public.shed_results);
 assert (select version=5 from public.shed_games where code='QA25');
 assert public.shed_finish_game('QA25',5,g,v);
 assert not public.shed_finish_game('QA25',5,g,v);
 assert (select count(*)=2 from public.shed_results);
 assert (select place=1 from public.shed_results where user_id='00000000-0000-0000-0000-000000000002');
 assert (select count(*)=2 from public.shed_views where version=6);
 assert (select status='over' from public.shed_tables where code='QA25');
end $$;
rollback;
`);
console.log('PASS PostgreSQL permissions, rollback after failed view, mirrored places, duplicate delivery');
await db.close();
})().catch(e=>{console.error(e.message,e.where);process.exitCode=1});
