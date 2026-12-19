'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {accountAction,appleService}=require('../server/apple-account');
const {handle}=require('../server/handler');
const {FakeDb}=require('../server/fakedb');
const {supabaseTransport}=require('../src/net');
const cfg={url:'https://example.invalid',key:'public'};
function fixture(apple=true) {
  const db=new FakeDb();
  db.auth.getUser=async()=>({data:{user:{id:'owner',identities:apple?[{provider:'apple',identity_data:{sub:'apple-owner'}}]:[]}}});
  const grants=new Map();
  const from=db.from.bind(db);
  db.from=n=>n!=='shed_apple_grants'?from(n):{
    upsert:async r=>{grants.set(r.user_id,r);return {};},
    select:()=>({eq:(_,id)=>({maybeSingle:async()=>({data:grants.get(id)})})})
  };
  return {db,grants};
}
const deletion={op:'delete_me',confirm:'DELETE',privacyVersion:1};
test('Apple account validation, encrypted server storage and revoke before delete',async()=>{
  const {db,grants}=fixture();
  const calls=[];
  const apple={
    async seal(uid,sub,refresh){assert.deepEqual([uid,sub,refresh],['owner','apple-owner','test-grant']);return 'sealed';},
    async revoke(uid,value){assert.equal(uid,'owner');assert.equal(value,'sealed');assert.equal(db.deleted.length,0);calls.push(uid);}
  };
  const op=b=>handle(db,'owner',b,'',{account:()=>accountAction(db,'owner','session',b,apple)});
  await assert.rejects(accountAction(db,'wrong','session',deletion,apple));
  assert.equal((await op({...deletion,confirm:'NO'})).status,400);
  assert.equal((await op({op:'apple_grant',v:1,refresh:'test-grant'})).body.ok,true);
  assert.equal(grants.get('owner').sealed,'sealed');
  assert.equal((await op(deletion)).body.apple,'revoked');
  assert.deepEqual(calls,['owner']);
  assert.deepEqual(db.deleted,['owner']);
});
test('Apple outage allows retry without deleting, then explicit manual fallback',async()=>{
  const {db,grants}=fixture();
  const op=b=>handle(db,'owner',b,'',{account:()=>accountAction(db,'owner','session',b,{revoke:async()=>{throw Error('offline');}})});
  grants.set('owner',{sealed:'sealed'});
  assert.equal((await op(deletion)).status,409);
  assert.deepEqual(db.deleted,[]);
  assert.equal((await op({...deletion,manualApple:true})).body.apple,'manual');
  assert.deepEqual(db.deleted,['owner']);
});
test('legacy Apple accounts receive directions and email users get no Apple prompt',async()=>{
  for(const isApple of [true,false]){
    const {db}=fixture(isApple);
    const result=await accountAction(db,'owner','session',deletion,{});
    assert.equal(result.apple,isApple?'manual':'none');
  }
});
test('provider credentials travel only to the authenticated grant endpoint, never to local storage',async t=>{
  for(const provider of ['apple','google']){
    const memory={},calls=[];
    t.mock.method(global,'fetch',async(url,options)=>{
      calls.push({url,options});
      return {ok:true,json:async()=>calls.length===1?{access_token:'access',refresh_token:'session',provider_refresh_token:'provider-only',user:{id:'u1',is_anonymous:false}}:{ok:true}};
    });
    const api=supabaseTransport(cfg,{getItem:k=>memory[k],setItem:(k,v)=>{memory[k]=v;}});
    assert.ok((await api.finishOAuth('code','verifier',provider)).ok);
    assert.ok(!JSON.stringify(memory).includes('provider-only'));
    assert.equal(calls.length,provider==='apple'?2:1);
    if(provider==='apple'){
      assert.match(calls[1].url,/functions\/v1\/shed/);
      assert.equal(calls[1].options.headers.Authorization,'Bearer access');
      assert.equal(JSON.parse(calls[1].options.body).refresh,'provider-only');
    }
    t.mock.restoreAll();
  }
});
test('local cleanup does not create a new user, mismatched owner stops before any request',async t=>{
  const api=supabaseTransport(cfg);
  const calls=[];
  t.mock.method(global,'fetch',async(url,options)=>{
    calls.push({url,options});
    return {ok:true,json:async()=>true};
  });
  await assert.rejects(api.localRecords('another','i',[]));
  assert.equal(calls.length,0);
  assert.ok(await api.localRecords(null,'i',['board']));
  assert.equal(calls.length,1);
  assert.equal(JSON.parse(calls[0].options.body).p_action,'erase_guest');
  assert.equal(calls[0].options.headers.Authorization,undefined);
});
test('Apple grant is encrypted, bound to its account, verified by subject and revoked via Apple',async()=>{
  const settings={SHIPHEAD_GRANT_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),SHIPHEAD_APPLE_KEY:'fixture'};
  const post=[];
  const service=appleService({env:k=>settings[k],jose:{
    createRemoteJWKSet:()=>null,importPKCS8:async()=>null,
    SignJWT:class{setProtectedHeader(){return this;}setIssuer(){return this;}setSubject(){return this;}setAudience(){return this;}setIssuedAt(){return this;}setExpirationTime(){return this;}sign(){return 'fixture';}},
    jwtVerify:async()=>({payload:{sub:'owner'}})
  },request:async(url,o)=>{post.push([url,o.body]);return {status:200,ok:true,json:async()=>({id_token:'fixture'})};}});
  await assert.rejects(service.seal('uid','other','refresh'));
  const sealed=await service.seal('uid','owner','refresh');
  assert.ok(!sealed.includes('refresh'));
  await assert.rejects(service.revoke('another',sealed));
  await service.revoke('uid',sealed);
  assert.equal(post.length,3);
  assert.equal(post[2][0],'https://appleid.apple.com/auth/revoke');
  assert.equal(post[2][1].get('token'),'refresh');
});
