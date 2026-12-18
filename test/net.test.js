'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Net = require('../src/net.js');
const cfg = { url: 'https://x.supabase.co/', key: 'pub' };

test('deletion never signs up a replacement guest or retries as another account', async () => {
  for (const refresh of [{status:401}, login(2), login(1)]) {
    let sent=0;
    const {f,calls}=fakeFetch((url,opt)=>url.includes('/token?') ? refresh : url.includes('/signup') ? login(1) :
      JSON.parse(opt.body).op==='profile' ? {status:200,body:{ok:true}} :
      ++sent===1 ? {status:401} : {status:200,body:{ok:true}});
    global.fetch=f;
    const t=Net.supabaseTransport(cfg);
    const action={op:'delete_me',confirm:'DELETE'};
    await assert.rejects(t.call(action),/No account/);
    await t.call({op:'profile',name:'Test'});
    if (refresh.body?.user?.id==='u1') assert.equal((await t.call(action)).body.ok,true);
    else await assert.rejects(t.call(action),/Account changed|sign in again/);
    assert.equal(t.uid,'u1');
    assert.equal(calls.filter(c=>c.url.includes('/signup')).length,1);
    assert.ok(calls.filter(c=>c.url.includes('/functions/')).every(c=>c.opt.headers.Authorization==='Bearer tok1'));
  }
});

function fakeFetch(script) {
  const calls = [];
  const f = async (url, opt) => { calls.push({ url, opt }); const r = script(url, opt, calls.length); return { ok: r.status < 400, status: r.status, json: async () => r.body }; };
  return { f, calls };
}
const login = (n = 1) => ({ status: 200, body: { access_token: 'tok' + n, refresh_token: 'ref' + n, expires_in: 3600, user: { id: 'u' + n } } });

test('signs in anonymously once, then reuses the session', async () => {
  const { f, calls } = fakeFetch(url => (url.includes('/auth/v1/signup') ? login() : { status: 200, body: { ok: true } }));
  global.fetch = f;
  const t = Net.supabaseTransport(cfg);
  await t.call({ op: 'profile', name: 'A' });
  await t.call({ op: 'profile', name: 'A' });
  assert.equal(calls.filter(c => c.url.includes('/auth/v1/signup')).length, 1);
  const last = calls.at(-1);
  assert.equal(last.url, 'https://x.supabase.co/functions/v1/shed?forceFunctionRegion=eu-west-2');
  assert.equal(last.opt.headers.Authorization, 'Bearer tok1');
  assert.equal(last.opt.headers.apikey, 'pub');
  assert.equal(t.uid, 'u1');
});

test('a 401 from the function signs in again and retries once', async () => {
  let fn = 0;
  const { f, calls } = fakeFetch(url => {
    if (url.includes('/auth/v1/signup')) return login(calls.filter(c => c.url.includes('signup')).length);
    return ++fn === 1 ? { status: 401, body: { error: 'Please sign in' } } : { status: 200, body: { ok: true } };
  });
  global.fetch = f;
  const t = Net.supabaseTransport(cfg);
  const r = await t.call({ op: 'profile', name: 'A' });
  assert.equal(r.status, 200);
  assert.equal(calls.filter(c => c.url.includes('/auth/v1/signup')).length, 2);
});

test('an expired session is refreshed, and a failed refresh signs in fresh', async () => {
  const mem = { 'ms.online.session': JSON.stringify({ access: 'old', refresh: 'r', uid: 'u0', exp: Date.now() - 1000 }) };
  const store = { getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } };
  let { f, calls } = fakeFetch(url => (url.includes('grant_type=refresh_token') ? login(7) : { status: 200, body: [] }));
  global.fetch = f;
  const t = Net.supabaseTransport(cfg, store);
  await t.view('ABCDE');
  assert.ok(calls[0].url.includes('refresh_token'));
  assert.equal(JSON.parse(mem['ms.online.session']).access, 'tok7');
  ({ f, calls } = fakeFetch(url => (url.includes('grant_type=refresh_token') ? { status: 400, body: {} } : url.includes('signup') ? login(9) : { status: 200, body: [] })));
  global.fetch = f;
  mem['ms.online.session'] = JSON.stringify({ access: 'old', refresh: 'bad', uid: 'u0', exp: 0 });
  await Net.supabaseTransport(cfg, store).view('ABCDE');
  assert.ok(calls.some(c => c.url.includes('signup')));
});

test('view asks for my own row only, and the lobby joins seats with names', async () => {
  const { f, calls } = fakeFetch(url => {
    if (url.includes('signup')) return login();
    if (url.includes('shed_views')) return { status: 200, body: [{ version: 3, view: { me: 0 } }] };
    if (url.includes('shed_tables')) return { status: 200, body: [{ status: 'lobby', host: 'u1', rules: {}, max_players: 4 }] };
    if (url.includes('shed_seats')) return { status: 200, body: [{ user_id: 'u1', seat: 0 }, { user_id: 'u2', seat: 1 }] };
    if (url.includes('shed_profiles')) return { status: 200, body: [{ id: 'u1', name: 'Ann' }] };
    return { status: 404, body: {} };
  });
  global.fetch = f;
  const t = Net.supabaseTransport(cfg);
  await t.call({ op: 'profile', name: 'A' }).catch(() => {});
  const v = await t.view('AB CDE');
  assert.equal(v.version, 3);
  assert.ok(calls.at(-1).url.includes('code=eq.AB%20CDE') && calls.at(-1).url.includes('user_id=eq.u1'));
  const l = await t.lobby('ABCDE');
  assert.deepEqual(l.seats.map(s => s.name), ['Ann', 'Player']);
  assert.equal(l.max, 4);
});

test('a missing table reads as null, and network failure is an error', async () => {
  global.fetch = fakeFetch(url => (url.includes('signup') ? login() : { status: 200, body: [] })).f;
  const t = Net.supabaseTransport(cfg);
  assert.equal(await t.lobby('NOPE2'), null);
  global.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(() => Net.supabaseTransport(cfg).call({}), /fetch/);
});

test('Google or Apple sign-in: a new phone goes to the provider, an anonymous phone links to its own account', async () => {
  const mem = {};
  const store = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = v; } };
  const { f, calls } = fakeFetch(url => (url.includes('/auth/v1/signup') ? login() : url.includes('identities/authorize') ? { status: 200, body: { url: 'https://accounts.google.com/o/oauth2/auth?x=1' } } : { status: 200, body: {} }));
  global.fetch = f;
  const t = Net.supabaseTransport(cfg, store);
  const fresh = await t.oauthUrl('google', 'https://playshiphead.com/', false);
  assert.equal(fresh, 'https://x.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fplayshiphead.com%2F');
  assert.equal(calls.length, 0, 'no call before there is a session');
  await t.call({ op: 'profile', name: 'A' });
  const linked = await t.oauthUrl('apple', 'https://playshiphead.com/', true);
  assert.equal(linked, 'https://accounts.google.com/o/oauth2/auth?x=1');
  const c = calls.at(-1);
  assert.ok(c.url.includes('/auth/v1/user/identities/authorize?provider=apple'));
  assert.ok(c.url.includes('skip_http_redirect=true'));
  assert.equal(c.opt.headers.Authorization, 'Bearer tok1');
});

test('Apple and Google sign-in bind the code exchange to this device', async () => {
  const { f, calls } = fakeFetch(() => login());
  global.fetch = f;
  const t = Net.supabaseTransport(cfg);
  for (const name of ['apple','google']) {
    const url = new URL(await t.oauthUrl(name,'com.playshiphead.app://callback',false,'hash'));
    assert.equal(url.searchParams.get('code_challenge'), 'hash');
    assert.equal(url.searchParams.get('code_challenge_method'), 's256');
  }
  assert.equal((await t.finishOAuth('', 'verifier')).ok,false);
  assert.equal(calls.length,0);
  assert.equal((await t.finishOAuth('code', 'verifier')).uid,'u1');
  assert.deepEqual(JSON.parse(calls[0].opt.body), { auth_code:'code', code_verifier:'verifier' });
  assert.equal(t.token,'tok1');
});

test('saved records never fall back to a new anonymous account after a 401', async () => {
  const mem = { 'ms.saved':'1', 'ms.online.session':JSON.stringify({uid:'saved',access:'expired',refresh:'old',exp:Date.now()+100000}) };
  const { f, calls } = fakeFetch(() => ({status:401,body:{}}));
  global.fetch = f;
  const t = Net.supabaseTransport(cfg,{getItem:k=>mem[k]});
  await assert.rejects(t.call({op:'save_put'}), /sign in again/);
  assert.equal(t.uid,'saved');
  assert.equal(calls.some(c=>c.url.includes('signup')),false);
});

test('password login, account-bound change, private paginated results and local logout', async () => {
  const {f,calls} = fakeFetch(url => {
    if (url.includes('grant_type=password')) return {...login(), body:{...login().body,user:{id:'u1',is_anonymous:false}}};
    if (url.includes('shed_results')) return {status:200,body:[]};
    return {status:200,body:{id:'u1'}};
  });
  global.fetch=f;
  const t=Net.supabaseTransport({...cfg,captcha:async()=>'challenge'});
  assert.equal((await t.passwordSignIn('a@example.com','sample')).ok,true);
  assert.equal(JSON.parse(calls[0].opt.body).gotrue_meta_security.captcha_token,'challenge');
  assert.equal((await t.setPassword('sample','wrong')).ok,false);
  assert.equal(calls.length,1);
  assert.equal((await t.setPassword('sample','u1')).ok,true);
  assert.equal(calls[1].opt.headers.Authorization,'Bearer tok1');
  assert.deepEqual(await t.finishes(100),[]);
  assert.match(calls[2].url,/user_id=eq.u1.*offset=100/);
  assert.equal(await t.signOutHere('u1'),true);
  assert.match(calls[3].url,/logout[?]scope=local/);
  assert.equal(t.uid,null);
  assert.deepEqual(await t.finishes(),[]);
});
