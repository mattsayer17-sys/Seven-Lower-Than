// Isolated PostgreSQL only. Install @electric-sql/pglite into .release/account-qa.
const {PGlite}=require('../.release/account-qa/node_modules/@electric-sql/pglite');
const assert=require('node:assert/strict');
const read=p=>require('node:fs').readFileSync(p,'utf8');
(async()=>{
 const db=new PGlite();
 const a='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', b='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
 const install='a123456789abcdefgh', board='1234567890abcdef1234567890abcdef';
 const sql=q=>db.exec(q);
 const get=async q=>(await db.query(q)).rows[0].v;
 try {
  await sql(`create role anon;create role authenticated;create role service_role;
    create schema auth;create table auth.users(id uuid primary key);
    insert into auth.users values('${a}'),('${b}');
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    grant usage on schema auth to anon, authenticated;
    create table public.shed_daily(anon text);create table public.shed_feedback(anon text);create table public.shed_events(anon text);
    grant insert on public.shed_daily,public.shed_events,public.shed_feedback to authenticated,anon;`);
  await sql(read('server/sql/2026-11-24-protection.sql').split('-- 2.')[0]);
  await sql('begin;'+read('supabase/migrations/20261219061450_account_privacy.sql')+';commit;');
  const action=(name='bind',id=install)=>get(`select public.shed_local_records('${id}',array['${board}'],'${name}') v`);
  await sql(`set role anon;insert into shed_daily values('${board}');insert into shed_events values('${install}');
    insert into shed_feedback values('${install}');reset role;`);
  assert.equal(await action(),false);
  assert.equal(await action('erase_guest','tiny'),false);
  await sql(`set role authenticated; set test.uid='${b}'; insert into shed_feedback values('${install}','${a}');reset role;`);
  assert.equal(await get('select account_id v from shed_feedback where account_id is not null'),b);
  await sql(`set role authenticated; set test.uid='${a}'`);
  assert.equal(await action(),true);
  assert.equal(await action('erase_guest'),false);
  await assert.rejects(sql('select * from shed_apple_grants'),/permission denied/);
  await sql(`reset role;insert into shed_apple_grants values('${a}',repeat('a',50)),('${b}',repeat('b',50));
    set role anon;set test.uid='';insert into shed_events values('${install}');`);
  assert.equal(await action('erase_guest'),true);
  await sql('reset role');
  for(const t of ['shed_feedback','shed_events','shed_daily','shed_apple_grants'])
    assert.equal(await get(`select count(*)::int v from ${t} where account_id='${a}'`.replace('account_id',t==='shed_apple_grants'?'user_id':'account_id')),1);
  await sql(`delete from auth.users where id='${a}'`);
  for(const t of ['shed_feedback','shed_events','shed_daily','shed_apple_grants'])
    assert.equal(await get(`select count(*)::int v from ${t}`),['shed_feedback','shed_apple_grants'].includes(t)?1:0);
  console.log('PASS anonymous cleanup, owner binding, no forged owner, no client grant reads, cross-account isolation and deletion cascades');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
