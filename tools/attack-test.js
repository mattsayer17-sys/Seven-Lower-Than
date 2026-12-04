'use strict';
// Plays a hostile, signed-in browser against the LIVE database (run: node tools/attack-test.js).
// Every write and every private read must be refused; anything marked OPEN is a hole. Cleans up its own users.
const Net = require('../src/net.js');
const Online = require('../src/online.js');
const CFG = require('../src/online-config.js');
const cfg = { url: CFG.url, key: CFG.key };
(async () => {
  const a = Net.supabaseTransport(cfg), b = Net.supabaseTransport(cfg);
  await new Online.Client(a).profile('Test Atk');
  const victim = new Online.Client(b);
  await victim.profile('Test Vic');
  const code = await victim.create({}, 2);
  let holes = 0;
  const go = async (label, method, path, body) => {
    const r = await fetch(cfg.url + path, { method, headers: { apikey: cfg.key, Authorization: 'Bearer ' + a.token, 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: body ? JSON.stringify(body) : undefined });
    let rows = null;
    try { rows = JSON.parse(await r.text()); } catch (e) { /* not json */ }
    const open = r.ok && Array.isArray(rows) && rows.length > 0;
    if (open) holes++;
    console.log((open ? 'OPEN ' : 'shut ') + r.status + '  ' + label);
  };
  await go('create my own profile with any name', 'POST', '/rest/v1/shed_profiles', { id: a.uid, name: 'rude' });
  await go('rename myself directly', 'PATCH', '/rest/v1/shed_profiles?id=eq.' + a.uid, { name: 'rude' });
  await go('take over another table', 'PATCH', '/rest/v1/shed_tables?code=eq.' + code, { host: a.uid });
  await go('sit myself at a table', 'POST', '/rest/v1/shed_seats', { code, user_id: a.uid, seat: 5 });
  await go('read full game state (every hand)', 'GET', '/rest/v1/shed_games?select=*');
  await go("read someone else's view", 'GET', '/rest/v1/shed_views?select=*&user_id=neq.' + a.uid);
  await go('read reports', 'GET', '/rest/v1/shed_reports?select=*');
  await go('read push tokens', 'GET', '/rest/v1/shed_push?select=*');
  await go('read rate-limit counters', 'GET', '/rest/v1/shed_hits?select=*');
  await go('fake a result', 'POST', '/rest/v1/shed_results', { code, user_id: a.uid, place: 1, players: 2 });
  await go('delete a table', 'DELETE', '/rest/v1/shed_tables?code=eq.' + code);
  await go('write a block directly', 'POST', '/rest/v1/shed_blocks', { blocker: a.uid, blocked: b.uid });
  await go('call shed_hit', 'POST', '/rest/v1/rpc/shed_hit', { p_key: 'x', p_limit: 1, p_window: 60 });
  await go('call shed_cleanup', 'POST', '/rest/v1/rpc/shed_cleanup', {});
  await go("read a table's reactions I'm not at", 'GET', '/rest/v1/shed_chat?select=*');
  // server ops someone else's table
  const r1 = await a.call({ op: 'start', code });
  const r2 = await a.call({ op: 'add_bot', code });
  const r3 = await a.call({ op: 'delete_me' });
  for (const [l, r, want] of [['start a table I do not host', r1, 403], ['add a computer to a table I do not host', r2, 403], ['delete account without confirming', r3, 400]]) {
    const ok = r.status === want || (r.status >= 400 && r.status < 500);
    if (!ok) holes++;
    console.log((ok ? 'shut ' : 'OPEN ') + r.status + '  ' + l);
  }
  for (const t of [a, b]) await t.call({ op: 'delete_me', confirm: 'DELETE' });
  console.log(holes ? holes + ' HOLE(S)' : 'all shut');
  process.exitCode = holes ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
