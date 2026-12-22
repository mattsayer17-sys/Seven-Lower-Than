'use strict';
// The edge function's logic against an in-memory database: lobby, start, whole games, hidden cards, bad input.
const test = require('node:test');
const assert = require('node:assert/strict');
const Shed = require('../src/engine.js');
const Presets = require('../src/presets.js');
const { handle, LIMITS, MIN_PROTO } = require('../server/handler.js');
const T = require('../server/table.js');

const { FakeDb } = require('../server/fakedb.js');

const U = ['u1', 'u2', 'u3', 'u4', 'u5'];
const NAMES = ['Ann', 'Ben', 'Cat', 'Dan', 'Eve'];
async function lobby(db, n, rules, max) {
  for (let i = 0; i < n; i++) assert.equal((await handle(db, U[i], { op: 'profile', name: NAMES[i] })).status, 200);
  const c = await handle(db, 'u1', { op: 'create', rules: rules || {}, max: max || 5 });
  assert.equal(c.status, 200, JSON.stringify(c.body));
  for (let i = 1; i < n; i++) assert.equal((await handle(db, U[i], { op: 'join', code: c.body.code })).status, 200);
  return c.body.code;
}
const views = (db, code) => db.t.shed_views.filter(v => v.code === code);

// A player who only knows what its own view says.
function choose(v, vary) {
  const p = v.players[v.me];
  if (v.phase === 'swap') return p.ready ? null : { type: 'ready' };
  if (v.phase !== 'play' || v.turn !== v.me) return null;
  const z = p.hand.length ? 'hand' : p.up.length ? 'up' : 'down';
  if (z === 'down') return { type: 'blind', id: p.myDown[0] };
  const by = {};
  const pool = p[z];
  for (const c of pool) (by[c.rank] = by[c.rank] || []).push(c);
  const ok = Object.values(by).filter(g => (!v.openingRank || g[0].rank === v.openingRank) && Shed.canPlayCard(v.rules, g[0], v.pile)).sort((a, b) => v.rules.ranks[a[0].rank].power - v.rules.ranks[b[0].rank].power);
  // Simulated players vary legal moves in long games instead of always leading lowest.
  if (vary && ok.length) {
    const group = ok[Math.floor(vary() * ok.length)];
    return { type: "play", ids: group.slice(0, 1 + Math.floor(vary() * group.length)).map(c => c.id) };
  }
  return ok.length ? { type: 'play', ids: ok[0].map(c => c.id) } : { type: 'pickup' };
}

// every card object found in a view, with the path it was found at
function cardsIn(x, path, out) {
  if (Array.isArray(x)) x.forEach((e, i) => cardsIn(e, path + '[' + i + ']', out));
  else if (x && typeof x === 'object') {
    if (typeof x.rank === 'string' && typeof x.suit === 'string') out.push({ id: x.id, path });
    else for (const k of Object.keys(x)) cardsIn(x[k], path + '.' + k, out);
  }
  return out;
}
function checkHidden(code, db) {
  const st = db.t.shed_games.find(g => g.code === code).state;
  for (const row of views(db, code)) {
    const v = row.view, me = v.me;
    const found = cardsIn(v, 'view', []);
    for (const c of found) {
      const okHand = c.path.startsWith('view.players[' + me + '].hand');
      const publicPlay = /^view\.trail\[\d+\]\.event\.cards?(?:\[\d+\])?$/.test(c.path) &&
        [...st.pile,...st.burned].some(q=>q.id===c.id);
      assert.ok(publicPlay || okHand || /^view\.players\[\d+\]\.up/.test(c.path) || c.path.startsWith('view.pile') || c.path.startsWith('view.lastEvent') || (c.path === 'view.follow.last' && v.pile.some(q => q && q.id === c.id)), 'card leaked at ' + c.path);
    }
    v.players.forEach((p, i) => { if (i !== me) { assert.ok(p.hand.every(c => c === null)); assert.equal(p.myDown, undefined); } assert.ok(p.down.every(c => c === null)); });
    assert.equal(v.draw, undefined);
    // and nothing that is secretly in the state shows up at a public spot by accident
    const secret = new Set(st.draw.map(c => c.id));
    st.players.forEach((p, i) => { p.down.forEach(c => secret.add(c.id)); if (i !== me) p.hand.forEach(c => secret.add(c.id)); });
    // lastEvent shows cards everyone just saw (played, flipped, or taken from the pile), so it is checked by the path rule above
    for (const c of found) if (!c.path.startsWith('view.lastEvent')) assert.ok(!secret.has(c.id), 'secret card ' + c.id + ' visible at ' + c.path);
  }
}

async function playOut(db, code, cap) {
  const vary = Shed.mulberry32(52);
  for (let step = 0; step < (cap || 4000); step++) {
    const tbl = db.t.shed_tables.find(t => t.code === code);
    if (tbl.status === 'over') return step;
    let moved = false;
    for (const row of views(db, code)) {
      const a = choose(row.view, step >= 150 ? vary : null);
      if (!a) continue;
      const r = await handle(db, row.user_id, { op: 'act', code, action: a });
      assert.equal(r.status, 200, 'seat ' + row.view.me + ' ' + JSON.stringify(a) + ' -> ' + JSON.stringify(r.body));
      checkHidden(code, db);
      moved = true;
      break;
    }
    assert.ok(moved, 'nobody could move at step ' + step);
  }
  throw new Error('game did not finish');
}

test('a profile comes first', async () => {
  const db = new FakeDb();
  assert.equal((await handle(db, 'u1', { op: 'create', rules: {} })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'profile', name: '   ' })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'profile', name: '<b>Ann</b>\u0000' })).status, 200);
  assert.equal(db.t.shed_profiles[0].name, 'bAnn/b');
});

test('creating a table gives a five character code, one seat, and clean rules', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  const r = await handle(db, 'u1', { op: 'create', rules: {} });
  assert.match(r.body.code, /^[A-Z2-9]{5}$/);
  assert.deepEqual(db.t.shed_seats.map(s => [s.user_id, s.seat]), [['u1', 0]]);
  assert.equal(db.t.shed_tables[0].status, 'lobby');
  assert.deepEqual(Presets.normalise(db.t.shed_tables[0].rules), Presets.normalise({}));
});

test('rules that clash are refused, and unknown junk is cleaned away', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  const clash = await handle(db, 'u1', { op: 'create', rules: { transparentOn: true, transparentRank: '8', skipOn: true, skipRank: '8' } });
  assert.equal(clash.status, 400);
  assert.match(clash.body.error, /clash/);
  const own = await handle(db, 'u1', { op: 'create', rules: { sevensLower: true, custom: [{ rank: '7', effect: 'burn' }] } });
  assert.equal(own.status, 400, 'a rule on a card that already has one');
  const junk = await handle(db, 'u1', { op: 'create', rules: { skipOn: true, evil: 'x', custom: 'nope' } });
  assert.equal(junk.status, 200);
  assert.equal(db.t.shed_tables.at(-1).rules.evil, undefined);
});

test('join, duplicate join, full table, unknown code', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2, {}, 2);
  assert.equal((await handle(db, 'u2', { op: 'join', code })).status, 200, 'joining twice is harmless');
  assert.equal(db.t.shed_seats.length, 2);
  await handle(db, 'u3', { op: 'profile', name: 'Cat' });
  const full = await handle(db, 'u3', { op: 'join', code });
  assert.equal(full.status, 409); assert.match(full.body.error, /full/);
  assert.equal((await handle(db, 'u3', { op: 'join', code: 'ZZZZZ' })).status, 404);
  assert.equal((await handle(db, 'u3', { op: 'join', code: code.toLowerCase() })).status, 409, 'codes are not case sensitive');
});

test('only the host starts, and only with two or more', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  const c = (await handle(db, 'u1', { op: 'create', rules: {} })).body.code;
  assert.equal((await handle(db, 'u1', { op: 'start', code: c })).status, 409, 'alone');
  await handle(db, 'u2', { op: 'profile', name: 'Ben' });
  await handle(db, 'u2', { op: 'join', code: c });
  assert.equal((await handle(db, 'u2', { op: 'start', code: c })).status, 403);
  assert.equal((await handle(db, 'u1', { op: 'start', code: c })).status, 200);
  assert.equal((await handle(db, 'u1', { op: 'start', code: c })).status, 409, 'twice');
  assert.equal(views(db, c).length, 2);
  assert.ok(views(db, c).every(v => v.version === 1));
  await handle(db, 'u3', { op: 'profile', name: 'Cat' });
  assert.equal((await handle(db, 'u3', { op: 'join', code: c })).status, 409, 'too late to join');
});

test('leaving: a guest frees a seat, the host closes the table, nobody leaves mid game', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 3);
  await handle(db, 'u3', { op: 'leave', code });
  assert.deepEqual(db.t.shed_seats.map(s => s.user_id).sort(), ['u1', 'u2']);
  await handle(db, 'u1', { op: 'start', code });
  assert.equal((await handle(db, 'u2', { op: 'leave', code })).status, 409);
  const db2 = new FakeDb();
  const c2 = await lobby(db2, 2);
  await handle(db2, 'u1', { op: 'leave', code: c2 });
  assert.equal(db2.t.shed_tables.length, 0);
  assert.equal(db2.t.shed_seats.length, 0);
});

test('whole games, 2 to 4 players, every preset, played from nothing but each seat\'s own view', async () => {
  let games = 0;
  for (const players of [2, 3, 4, 5]) {
    for (const p of Presets.PRESETS) {
      const db = new FakeDb();
      const code = await lobby(db, players, p.opts);
      assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 200);
      checkHidden(code, db);
      await playOut(db, code);
      const res = db.t.shed_results.filter(r => r.code === code);
      const game = db.t.shed_games.find(g=>g.code===code).state;
      assert.equal(game.stalemate,false);
      assert.equal(res.length, players);
      for(const row of res) assert.equal(game.seats[game.finished[row.place-1]],row.user_id);
      assert.deepEqual(res.map(r => r.place).sort(), Array.from({ length: players }, (_, i) => i + 1));
      assert.equal(db.t.shed_tables[0].status, 'over');
      games++;
    }
  }
  assert.equal(games, Presets.PRESETS.length * 4);
});

test('a game with your own rules, stingers included, plays out', async () => {
  const db = new FakeDb();
  const rules = { transparentOn: true, transparentRank: '4', skipOn: true, skipRank: '8', custom: [{ rank: '3', effect: 'stinger' }, { rank: 'K', effect: 'pickup' }, { rank: 'J', effect: 'reverse' }] };
  const code = await lobby(db, 3, rules);
  await handle(db, 'u1', { op: 'start', code });
  await playOut(db, code);
  const st = db.t.shed_games[0].state;
  assert.equal(st.phase, 'over');
  assert.equal(st.rules.ranks['3'].effect, 'stinger');
});

test('bad actions change nothing', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  await handle(db, 'u1', { op: 'start', code });
  const before = JSON.stringify(db.t.shed_games[0]);
  const bad = [
    [{ type: 'play', ids: [1] }, 'u1'],              // still swapping
    [{ type: 'nonsense' }, 'u1'], [null, 'u1'], [{}, 'u1'],
    [{ type: 'swap', hand: -1, up: 2 }, 'u1'], [{ type: 'swap', hand: 'a', up: 'b' }, 'u1'], [{ type: 'swap', hand: 1e9, up: 1 }, 'u1'],
    [{ type: 'ready' }, 'stranger'],
  ];
  for (const [a, who] of bad) {
    const r = await handle(db, who, { op: 'act', code, action: a });
    assert.ok(r.status === 400, JSON.stringify(a) + ' -> ' + r.status + ' ' + JSON.stringify(r.body));
  }
  assert.equal(JSON.stringify(db.t.shed_games[0]), before);
  // move to play, then bad plays
  for (const u of ['u1', 'u2']) await handle(db, u, { op: 'act', code, action: { type: 'ready' } });
  const g = db.t.shed_games[0].state;
  assert.equal(g.phase, 'play');
  const mover = g.seats[g.turn], other = g.seats[1 - g.turn];
  const v0 = db.t.shed_games[0].version;
  const hand = g.players[g.turn].hand;
  const worse = [
    [{ type: 'play', ids: [] }, mover], [{ type: 'play', ids: 'x' }, mover], [{ type: 'play', ids: [hand[0].id, hand[0].id] }, mover],
    [{ type: 'play', ids: [1, 2, 3, 4, 5] }, mover], [{ type: 'play', ids: [-1] }, mover], [{ type: 'play', ids: [hand[0].id] }, other],
    [{ type: 'blind', id: 999 }, mover], [{ type: 'pickup' }, other],
  ];
  for (const [a, who] of worse) assert.equal((await handle(db, who, { op: 'act', code, action: a })).status, 400, JSON.stringify(a));
  assert.equal(db.t.shed_games[0].version, v0);
});

test('a card you do not hold cannot be played, and a swap needs your own cards', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  await handle(db, 'u1', { op: 'start', code });
  const g = db.t.shed_games[0].state;
  const theirs = g.players[1].hand[0].id, mineUp = g.players[0].up[0].id;
  assert.equal((await handle(db, 'u1', { op: 'act', code, action: { type: 'swap', hand: theirs, up: mineUp } })).status, 400);
  for (const u of ['u1', 'u2']) await handle(db, u, { op: 'act', code, action: { type: 'ready' } });
  const st = db.t.shed_games[0].state;
  const mover = st.seats[st.turn], oppHand = st.players[1 - st.turn].hand[0].id;
  assert.equal((await handle(db, mover, { op: 'act', code, action: { type: 'play', ids: [oppHand] } })).status, 400);
});

test('a stale write is refused instead of overwriting', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  await handle(db, 'u1', { op: 'start', code });
  const real = db.from.bind(db);
  db.from = name => {
    const q = real(name);
    if (name === 'shed_games') { const run = q.run.bind(q); q.run = () => { const r = run(); if (q.op === 'select' && r.data) r.data.version = 0; return r; }; }
    return q;
  };
  const r = await handle(db, 'u1', { op: 'act', code, action: { type: 'ready' } });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /Out of date/);
});

test('acting before the game starts, after it ends, or at a table that does not exist', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  assert.equal((await handle(db, 'u1', { op: 'act', code, action: { type: 'ready' } })).status, 409);
  await handle(db, 'u1', { op: 'start', code });
  await playOut(db, code);
  assert.equal((await handle(db, 'u1', { op: 'act', code, action: { type: 'pickup' } })).status, 409);
  assert.equal((await handle(db, 'u1', { op: 'act', code: 'NOPE2', action: {} })).status, 404);
  assert.equal((await handle(db, 'u1', { op: 'weird', code })).status, 400);
});

test('the view hides everything it should, for every seat, at the start', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const players = [2, 3, 4, 5][seed % 3];
    const g = T.createTable({ rules: Shed.makeRuleset(), seed, players: Array.from({ length: players }, (_, i) => ({ id: 'u' + i, name: 'P' + i })) });
    for (let i = 0; i < players; i++) {
      const v = T.projectView(g, i);
      const secret = new Set(g.draw.map(c => c.id));
      g.players.forEach((p, k) => { p.down.forEach(c => secret.add(c.id)); if (k !== i) p.hand.forEach(c => secret.add(c.id)); });
      const text = JSON.stringify(v);
      for (const id of secret) assert.ok(!new RegExp('"id":' + id + ',"rank"').test(text), 'seed ' + seed + ' seat ' + i + ' sees card ' + id);
      assert.equal(v.players[i].myDown.length, 3);
    }
  }
});

test('the deployed bundle carries the current engine, not an old copy', () => {
  const esbuild = require('esbuild');
  const out = esbuild.buildSync({ entryPoints: ['server/entry.mjs'], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], external: ['jsr:*','npm:*'], write: false, logLevel: 'silent' }).outputFiles[0].text;
  for (const must of ['takePile', 'Plays on anything. Only the same rank can be played on it', 'ce === "transparent") return true', 'if (ce === "stinger") return true']) assert.ok(out.includes(must), 'bundle is missing: ' + must);
});

// ---- house rule votes before the game ----
const flip = { type: 'flag', key: 'fourBurns', value: false };
const row = (db, code) => db.t.shed_tables.find(t => t.code === code);

test('a guest can switch Classic to Extreme with consent, including late arrivals',async()=>{
  const db=new FakeDb(), code=await lobby(db,2,{format:'classic'});
  const call=(id,op,extra={})=>handle(db,id,{op,code,v:3,...extra});
  const propose=value=>call('u2','propose',{change:{type:'format',value}});
  assert.equal((await propose('unknown')).status,400);
  assert.equal((await propose('classic')).status,400);
  assert.equal((await call('u1','propose',{change:flip})).status,400);
  assert.equal((await propose('extreme')).status,200);
  assert.equal((await call('u1','start')).status,409);
  assert.equal((await call('u1','vote',{choice:'yes',v:1})).status,426);
  await call('u3','profile',{name:'Cat'});
  assert.equal((await call('u3','join',{v:1})).status,426);
  assert.equal((await call('u3','join')).status,200);
  await call('u1','vote',{choice:'yes'});
  assert.equal(row(db,code).rules.format,'classic');
  await call('u3','vote',{choice:'no'});
  assert.equal(row(db,code).vote,null);
  assert.equal(row(db,code).rules.format,'classic');
  await propose('extreme');
  await call('u1','vote',{choice:'yes'});
  row(db,code).vote.deadline=Date.now()-1;
  await call('u2','tick');
  assert.equal(row(db,code).rules.format,'classic');
  await propose('extreme');
  for(const id of ['u1','u3']) await call(id,'vote',{choice:'yes'});
  assert.equal(row(db,code).rules.format,'extreme');
  assert.equal(row(db,code).rules.jokers,true);
  assert.equal((await call('u1','start')).status,200);
  for(const {view} of views(db,code)) assert.ok(view.rules.ranks.Joker);
});

test('switching back restores this table’s House settings and excludes bots from voting',async()=>{
  const db=new FakeDb(), code=await lobby(db,1,{format:'house',fourBurns:false});
  await handle(db,'u1',{op:'add_bot',code});
  for(const value of ['extreme','classic','house']){
    assert.equal((await handle(db,'u1',{op:'propose',code,v:3,change:{type:'format',value}})).status,200);
    assert.equal(row(db,code).rules.format,value);
  }
  assert.equal(row(db,code).rules.fourBurns,false);
  assert.ok(!row(db,code).rules.jokers);
});

test('legacy online tables restore fixed cards and reject proposals to change them', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2, { sevensLower: false, lowerRank: 'A', transparentOn: true });
  assert.equal(row(db, code).rules.lowerRank, '7');
  assert.equal(row(db, code).rules.sevensLower, true);
  for (const change of [
    { type: 'flag', key: 'sevensLower', value: false },
    { type: 'rank', key: 'lowerRank', value: 'J' },
    { type: 'flag', key: 'skipOn', value: true, rank: '2' },
    { type: 'addCustom', rank: '7', power: 19 },
    { type: 'rank', key: 'transparentRank', value: '10' },
  ]) {
    assert.equal((await handle(db, 'u2', { op: 'propose', code, change })).status, 400);
    assert.equal(row(db, code).vote ?? null, null);
  }
  assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 200);
  for (const {view} of views(db, code)) {
    assert.deepEqual(view.rules.ranks, Shed.makeRuleset({transparentOn: true}).ranks);
  }
});

test('votes: a majority changes the rules, and the host can then start', async () => {
  const db = new FakeDb(), code = await lobby(db, 3, { format: 'house' });
  assert.equal((await handle(db, 'u2', { op: 'propose', code, change: flip })).status, 200);
  assert.equal(row(db, code).vote.status, 'open', 'the proposer is one yes of three');
  assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 409, 'cannot start with a vote open');
  assert.equal((await handle(db, 'u3', { op: 'vote', code, choice: 'no' })).status, 200);
  assert.equal(row(db, code).vote.status, 'open', 'one yes, one no, one to go');
  assert.equal((await handle(db, 'u1', { op: 'vote', code, choice: 'yes' })).status, 200);
  const t = row(db, code);
  assert.equal(t.vote, null);
  assert.equal(t.rules.fourBurns, false, 'the passed change is applied');
  assert.equal(t.rules.format, 'house');
  assert.match(t.note, /^Passed/);
  assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 200);
  assert.equal(db.t.shed_games[0].state.rules.ranks['7'].effect, 'lower');
  assert.equal(db.t.shed_games[0].state.rules.fourOfAKindBurns, false, 'the game uses the voted rules');
});

test('votes: a tie goes to the host', async () => {
  const db = new FakeDb(), code = await lobby(db, 2);
  await handle(db, 'u2', { op: 'propose', code, change: flip });
  await handle(db, 'u2', { op: 'vote', code, choice: 'yes' });
  assert.equal(row(db, code).rules.fourBurns, true, 'one yes is not enough yet');
  await handle(db, 'u1', { op: 'vote', code, choice: 'no' });
  assert.equal(row(db, code).vote, null);
  assert.equal(row(db, code).rules.fourBurns, true, 'host said no on a tie');
  assert.match(row(db, code).note, /Voted down/);
});

test('votes: only seated players, one vote each, one open vote, real changes only', async () => {
  const db = new FakeDb(), code = await lobby(db, 4);
  await handle(db, 'u5', { op: 'profile', name: 'Eve' });
  assert.equal((await handle(db, 'u5', { op: 'propose', code, change: flip })).status, 403);
  assert.equal((await handle(db, 'u1', { op: 'propose', code, change: { type: 'nonsense' } })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'propose', code, change: 'x' })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'propose', code, change: flip })).status, 200);
  assert.equal((await handle(db, 'u2', { op: 'propose', code, change: flip })).status, 400, 'a vote is already open');
  assert.equal((await handle(db, 'u2', { op: 'vote', code, choice: 'maybe' })).status, 400);
  assert.equal((await handle(db, 'u5', { op: 'vote', code, choice: 'yes' })).status, 403);
  assert.equal((await handle(db, 'u2', { op: 'vote', code, choice: 'yes' })).status, 200);
  assert.equal(row(db, code).vote.status, 'open', 'two of four is not a majority');
  assert.equal((await handle(db, 'u2', { op: 'vote', code, choice: 'no' })).status, 400, 'no changing your mind');
  assert.equal((await handle(db, 'u3', { op: 'cancel', code })).status, 400, 'only the proposer or host can withdraw');
  assert.equal((await handle(db, 'u1', { op: 'cancel', code })).status, 200);
  assert.equal(row(db, code).vote, null);
  assert.match(row(db, code).note, /^Withdrawn/);
});

test('votes: running out of time ends the vote, and a stale write is refused', async () => {
  const db = new FakeDb(), code = await lobby(db, 3);
  await handle(db, 'u2', { op: 'propose', code, change: flip });
  assert.equal((await handle(db, 'u1', { op: 'tick', code })).status, 200);
  assert.ok(row(db, code).vote, 'not expired yet');
  row(db, code).vote.deadline = Date.now() - 1;
  assert.equal((await handle(db, 'u3', { op: 'tick', code })).status, 200);
  assert.equal(row(db, code).vote, null, 'expired vote is settled');
  assert.match(row(db, code).note, /time ran out|Voted down|Passed/);
  // two writers racing on the same revision: the second must be told to retry
  await handle(db, 'u2', { op: 'propose', code, change: flip });
  const rev = row(db, code).rev;
  const orig = db.from.bind(db);
  let bumped = false;
  db.from = n => { const q = orig(n); if (n === 'shed_tables' && !bumped) { const run = q.run.bind(q); q.run = function () { if (this.op === 'update' && !bumped) { bumped = true; row(db, code).rev = rev + 5; } return run(); }; } return q; };
  assert.equal((await handle(db, 'u1', { op: 'vote', code, choice: 'yes' })).status, 409);
});

test('votes: a voter leaving can settle the vote', async () => {
  const db = new FakeDb(), code = await lobby(db, 4);
  await handle(db, 'u1', { op: 'propose', code, change: flip });
  await handle(db, 'u2', { op: 'vote', code, choice: 'yes' });
  assert.equal(row(db, code).vote.status, 'open');
  await handle(db, 'u4', { op: 'leave', code });
  assert.equal(db.t.shed_seats.filter(x => x.code === code).length, 3);
  assert.equal(row(db, code).vote, null, 'two yes of three voters is a majority');
  assert.equal(row(db, code).rules.fourBurns, false);
});

test('votes: nothing once the game is running', async () => {
  const db = new FakeDb(), code = await lobby(db, 2);
  await handle(db, 'u1', { op: 'start', code });
  assert.equal((await handle(db, 'u1', { op: 'propose', code, change: flip })).status, 409);
});

test('names: rude ones refused by the server, clean ones saved', async () => {
  const db = new FakeDb();
  assert.equal((await handle(db, 'u1', { op: 'profile', name: 'f.u.c.k' })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'profile', name: 'f.u.c.k' })).body.error, 'Try another name');
  assert.equal(db.t.shed_profiles.length, 0);
  assert.equal((await handle(db, 'u1', { op: 'profile', name: '  Lucky   Fox 42 ' })).status, 200);
  assert.equal(db.t.shed_profiles[0].name, 'Lucky Fox 42');
  assert.equal(db.t.shed_profiles[0].avatar, '🦊');
  assert.equal((await handle(db, 'u1', { op: 'profile', name: 'Big4ss' })).status, 400);
  assert.equal(db.t.shed_profiles[0].name, 'Lucky Fox 42');
});

test('reactions: seated players only, fixed list only, throttled, gone with the table', async () => {
  const db = new FakeDb();
  let now = 1e12;
  const realNow = Date.now;
  Date.now = () => now;
  db.now = () => now;
  try {
    const code = await lobby(db, 2);
    await handle(db, 'u5', { op: 'profile', name: 'Eve' });
    assert.equal((await handle(db, 'u5', { op: 'react', code, text: '👍' })).status, 403);
    assert.equal((await handle(db, 'u1', { op: 'react', code, text: 'you are rubbish' })).status, 400);
    assert.equal((await handle(db, 'u1', { op: 'react', code, text: '' })).status, 400);
    assert.equal((await handle(db, 'u1', { op: 'react', code, text: '😂' })).status, 200);
    assert.equal((await handle(db, 'u1', { op: 'react', code, text: '🔥' })).status, 429);
    assert.equal((await handle(db, 'u2', { op: 'react', code, text: 'Nice one' })).status, 200);
    now += 1300;
    assert.equal((await handle(db, 'u1', { op: 'react', code, text: '🔥' })).status, 200);
    assert.deepEqual(db.t.shed_chat.map(c => [c.user_id, c.body]), [['u1', '😂'], ['u2', 'Nice one'], ['u1', '🔥']]);
    now += 1300;
    assert.equal((await handle(db,'u2',{op:'react',code,text:'Bugsy'})).status,200);
    assert.equal(db.t.shed_chat.at(-1).body,'Bugsy');
    assert.equal((await handle(db,'u2',{op:'react',code,text:'Bugsy'})).status,429);
    assert.equal((await handle(db, 'u1', { op: 'react', code: 'ZZZZZ', text: '👍' })).status, 404);
    await handle(db, 'u1', { op: 'leave', code });
    assert.equal(db.t.shed_chat.length, 0);
  } finally { Date.now = realNow; }
});

test('peek: an invite shows whose table, how full and the rules, before you pick a name', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  const r = await handle(db, 'stranger', { op: 'peek', code });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.host, r.body.seated, r.body.max, r.body.status, r.body.mine], ['Ann', 2, 5, 'lobby', false]);
  assert.ok(r.body.rules && typeof r.body.rules === 'object');
  assert.equal((await handle(db, 'u2', { op: 'peek', code })).body.mine, true);
  assert.equal((await handle(db, 'stranger', { op: 'peek', code: 'NOPE1' })).status, 404);
  assert.equal(db.t.shed_profiles.some(p => p.id === 'stranger'), false);
});

test('face-down follow-up: the open go shows in every view, a try turns the card for everyone, Done ends it', () => {
  const T = require('../server/table.js');
  const g = T.createTable({ rules: require('../src/engine.js').makeRuleset({ blindFollow: true }), seed: 5, players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] });
  g.phase = 'play'; g.turn = 0; g.pile = [];
  const p = g.players[0];
  g.burned.push(...p.hand.splice(0), ...p.up.splice(0));
  assert.equal(T.applyAction(g, 'a', { type: 'blind', id: p.down[0].id }).ok, false);
  g.burned.push(...g.draw.splice(0));
  const r = T.applyAction(g, 'a', { type: 'blind', id: p.down[0].id });
  assert.equal(r.ok, true);
  assert.ok(g.follow);
  const theirs = T.projectView(g, 1);
  assert.equal(theirs.follow.pi, 0);
  assert.ok(theirs.players[0].down.every(c => c === null));
  const t = T.applyAction(g, 'a', { type: 'blind', id: p.down[0].id });
  assert.equal(t.ok, true);
  assert.equal(T.projectView(g, 1).lastEvent.type, 'follow');
  if (g.follow) assert.equal(T.applyAction(g, 'a', { type: 'done' }).ok, true);
  assert.equal(g.follow, null);
  assert.equal(T.applyAction(g, 'a', { type: 'done' }).ok, false);
});


test('rematch: the first to ask opens a table with the same rules, the next is seated at it', async () => {
  const { handle } = require('../server/handler.js');
  const { FakeDb, lobbyOf } = require('../server/fakedb.js');
  const db = new FakeDb();
  await handle(db, 'a', { op: 'profile', name: 'Matt' });
  await handle(db, 'b', { op: 'profile', name: 'Tali' });
  const code = (await handle(db, 'a', { op: 'create', rules: { blindFollow: true, skipOn: true }, max: 2 })).body.code;
  await handle(db, 'b', { op: 'join', code });
  assert.equal((await handle(db, 'b', { op: 'rematch', code })).status, 409, 'not before the game is over');
  db.t.shed_tables.find(t => t.code === code).status = 'over';
  assert.equal((await handle(db, 'c', { op: 'rematch', code })).status, 400, 'needs a name first');
  const r1 = await handle(db, 'b', { op: 'rematch', code });
  assert.equal(r1.status, 200); assert.equal(r1.body.made, true);
  assert.equal(lobbyOf(db, code).next, r1.body.code);
  const r2 = await handle(db, 'a', { op: 'rematch', code });
  assert.equal(r2.body.code, r1.body.code); assert.equal(r2.body.made, false);
  const lob = lobbyOf(db, r1.body.code);
  assert.deepEqual(lob.seats.map(s => s.name), ['Tali', 'Matt']);
  assert.equal(lob.host, 'b');
  assert.equal(lob.rules.blindFollow, true); assert.equal(lob.rules.skipOn, true);
  assert.equal(lob.status, 'lobby');
  const r3 = await handle(db, 'a', { op: 'rematch', code });
  assert.equal(r3.body.code, r1.body.code, 'asking twice is harmless');
  assert.equal(lobbyOf(db, r1.body.code).seats.length, 2);
});

test('head to head comes from the results table, the same for both players', async () => {
  const db = new FakeDb();
  const games = 3;
  for (let i = 0; i < games; i++) {
    const code = await lobby(db, 2);
    await handle(db, 'u1', { op: 'start', code });
    await playOut(db, code);
  }
  const a = (await handle(db, 'u1', { op: 'h2h', with: ['u2', 'u1', 'nobody', '<bad>'] })).body.h2h;
  const b = (await handle(db, 'u2', { op: 'h2h', with: ['u1'] })).body.h2h;
  assert.deepEqual(Object.keys(a), ['u2']);
  assert.equal(a.u2.n, games);
  assert.equal(a.u2.w + a.u2.l, games);
  assert.equal(a.u2.w, b.u1.l);
  assert.equal(a.u2.l, b.u1.w);
  assert.equal(a.u2.meRb, b.u1.theyRb);
  assert.equal(a.u2.theyRb, b.u1.meRb);
  assert.equal(a.u2.meRb + a.u2.theyRb, games); // two players: someone hits Rock Bottom every game
  assert.deepEqual((await handle(db, 'u3', { op: 'h2h', with: ['u1'] })).body.h2h, {});
  assert.deepEqual((await handle(db, 'u1', { op: 'h2h' })).body.h2h, {});
});

test('in a 3 player game, head to head compares places, Rock Bottom is last place only', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 3);
  await handle(db, 'u1', { op: 'start', code });
  await playOut(db, code);
  const place = Object.fromEntries(db.t.shed_results.map(r => [r.user_id, r.place]));
  const h = (await handle(db, 'u1', { op: 'h2h', with: ['u2', 'u3'] })).body.h2h;
  for (const o of ['u2', 'u3']) {
    assert.equal(h[o].w, place.u1 < place[o] ? 1 : 0);
    assert.equal(h[o].theyRb, place[o] === 3 ? 1 : 0);
    assert.equal(h[o].meRb, place.u1 === 3 ? 1 : 0);
  }
});

test('rate limits: a flood of requests from one user is turned away, others are not', async () => {
  const db = new FakeDb();
  db.limitsOn = true;
  db.now = () => 120000; // All requests in this burst share one fixed window.
  let last;
  for (let i = 0; i < 125; i++) last = await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  assert.equal(last.status, 429);
  assert.equal((await handle(db, 'u2', { op: 'profile', name: 'Ben' })).status, 200);
  // a new minute starts a new window
  db.now = () => 181000;
  assert.equal((await handle(db, 'u1', { op: 'profile' })).status, 200);
});

test('rate limits: one network is capped across users', async () => {
  const db = new FakeDb();
  db.limitsOn = true;
  db.now = () => 120000; // All requests in this burst share one fixed window.
  let st = 200;
  for (let i = 0; i < LIMITS.ip[0] + 10 && st === 200; i++) st = (await handle(db, 'n' + (i % 100), { op: 'peek', code: 'ZZZZZ' }, '1.2.3.4')).status === 429 ? 429 : 200;
  assert.equal(st, 429);
  assert.notEqual((await handle(db, 'n1', { op: 'peek', code: 'ZZZZZ' }, '5.6.7.8')).status, 429);
});

test('open table caps: hosting and seats', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  for (let i = 0; i < 3; i++) assert.equal((await handle(db, 'u1', { op: 'create', rules: {}, max: 5 })).status, 200);
  const r = await handle(db, 'u1', { op: 'create', rules: {}, max: 5 });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /3 tables open/);
  // leaving one frees a slot
  const code = db.t.shed_tables[0].code;
  assert.equal((await handle(db, 'u1', { op: 'leave', code })).status, 200);
  assert.equal((await handle(db, 'u1', { op: 'create', rules: {}, max: 5 })).status, 200);
});

test('delete my account: everything of mine goes, other players keep their tables', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 2);
  assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 200);
  // a finished table hosted by u2 stays for u2
  assert.equal((await handle(db, 'u2', { op: 'delete_me' })).status, 400); // needs confirming
  assert.equal((await handle(db, 'u2', { op: 'delete_me', confirm: 'DELETE' })).status, 200);
  assert.deepEqual(db.deleted, ['u2']);
  assert.ok(!db.t.shed_profiles.some(p => p.id === 'u2'));
  assert.ok(!db.t.shed_seats.some(s => s.user_id === 'u2'));
  assert.equal(db.t.shed_tables.find(t => t.code === code).status, 'over'); // u1 is not left waiting
  // a lobby I host goes with me; works even if I never picked a name
  await handle(db, 'u3', { op: 'profile', name: 'Cat' });
  const c3 = (await handle(db, 'u3', { op: 'create', rules: {}, max: 5 })).body.code;
  assert.equal((await handle(db, 'u3', { op: 'delete_me', confirm: 'DELETE' })).status, 200);
  assert.ok(!db.t.shed_tables.some(t => t.code === c3));
  assert.equal((await handle(db, 'nobody', { op: 'delete_me', confirm: 'DELETE' })).status, 200);
});

test('block and report: checked, and a blocked player cannot sit at my tables', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  await handle(db, 'u2', { op: 'profile', name: 'Ben' });
  assert.equal((await handle(db, 'u1', { op: 'block', user: 'u1' })).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'block', user: 'ghost' })).status, 404);
  assert.equal((await handle(db, 'u1', { op: 'block', user: 'u2' })).status, 200);
  assert.equal(db.t.shed_blocks.length, 1);
  const code = (await handle(db, 'u1', { op: 'create', rules: {}, max: 5 })).body.code;
  assert.equal((await handle(db, 'u2', { op: 'join', code })).status, 403);
  assert.equal((await handle(db, 'u1', { op: 'unblock', user: 'u2' })).status, 200);
  assert.equal((await handle(db, 'u2', { op: 'join', code })).status, 200);
  assert.equal((await handle(db, 'u1', { op: 'report', user: 'u2', reason: 'rude' })).status, 400);
  const r = await handle(db, 'u1', { op: 'report', user: 'u2', reason: 'name', code, block: true });
  assert.equal(r.status, 200);
  assert.equal(db.t.shed_reports[0].name_seen, 'Ben');
  assert.equal(db.t.shed_blocks.length, 1);
});

test('push: tokens register, game start and rematch tell the others, never the one who acted', async () => {
  const db = new FakeDb();
  const sent = [];
  const ctx = { notify: async (tokens, msg) => { sent.push({ tokens, msg }); } };
  const code = await lobby(db, 3);
  const tok = u => 'tok-' + u + '-abcdefghijklmnopqrstuvwxyz';
  for (const u of ['u1', 'u2', 'u3']) assert.equal((await handle(db, u, { op: 'push_token', token: tok(u) }, null, ctx)).status, 200);
  assert.equal((await handle(db, 'u1', { op: 'push_token', token: 'x' }, null, ctx)).status, 400);
  assert.equal((await handle(db, 'u1', { op: 'start', code }, null, ctx)).status, 200);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].tokens.sort(), [tok('u2'), tok('u3')]);
  assert.match(sent[0].msg.body, /Ann has dealt/);
  assert.equal(sent[0].msg.code, code);
  await playOut(db, code);
  const r = await handle(db, 'u2', { op: 'rematch', code }, null, ctx);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[1].tokens.sort(), [tok('u1'), tok('u3')]);
  assert.equal(sent[1].msg.code, r.body.code);
  // a broken sender never breaks the game
  const bad = { notify: async () => { throw new Error('apns down'); } };
  const c2 = (await handle(db, 'u1', { op: 'create', rules: {}, max: 5 })).body.code;
  await handle(db, 'u2', { op: 'join', code: c2 });
  assert.equal((await handle(db, 'u1', { op: 'start', code: c2 }, null, bad)).status, 200);
  // deleting the account removes the device token
  await handle(db, 'u3', { op: 'delete_me', confirm: 'DELETE' });
  assert.ok(!db.t.shed_push.some(p => p.user_id === 'u3'));
});

test('computer players: host adds them, they swap at once and play by nudges, one move per version', async () => {
  const db = new FakeDb();
  await handle(db, 'u1', { op: 'profile', name: 'Ann' });
  const code = (await handle(db, 'u1', { op: 'create', rules: {}, max: 3 })).body.code;
  assert.equal((await handle(db, 'u2', { op: 'profile', name: 'Ben' })).status, 200);
  assert.equal((await handle(db, 'u2', { op: 'join', code })).status, 200);
  assert.equal((await handle(db, 'u2', { op: 'add_bot', code })).status, 403); // host only
  const a = await handle(db, 'u1', { op: 'add_bot', code });
  assert.equal(a.status, 200);
  assert.equal(a.body.name, 'Ace');
  assert.equal((await handle(db, 'u1', { op: 'add_bot', code })).status, 409); // full at 3
  assert.equal((await handle(db, 'u1', { op: 'start', code })).status, 200);
  const st = () => db.t.shed_games.find(x => x.code === code);
  assert.deepEqual(st().state.bots, [2]);
  assert.equal(st().state.players[2].ready, true);
  // people lock in, then play; the computer only moves on a nudge once BOT_GAP has passed
  for (const u of ['u1', 'u2']) await handle(db, u, { op: 'act', code, action: { type: 'ready' } });
  let guard = 0, botMoves = 0;
  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  try {
    while (st().state.phase !== 'over' && guard++ < 3000) {
      const g = st().state, a = g.follow ? g.follow.pi : g.turn;
      if (g.bots.includes(a)) {
        st().updated_at = new Date(clock - 100).toISOString();
        assert.equal((await handle(db, 'u1', { op: 'nudge', code })).body.moved, false); // too soon
        st().updated_at = new Date(clock - 1000).toISOString();
        const v = st().version;
        assert.equal((await handle(db, 'u1', { op: 'nudge', code })).body.moved, true);
        assert.equal(st().version, v + 1);
        botMoves++;
      } else {
        const v = { state: g };
        const uid = g.seats[a];
        const view = T.projectView(g, a);
        const act = choose(Object.assign(view, { phase: g.phase }));
        await handle(db, uid, { op: 'act', code, action: act });
        if (st().state === g && st().version === v) break;
      }
    }
  } finally { Date.now = realNow; }
  assert.equal(st().state.phase, 'over');
  assert.ok(botMoves > 3);
  assert.equal(db.t.shed_results.filter(r => r.code === code).length, 3);
  // rematch brings the computer along
  const rm = await handle(db, 'u1', { op: 'rematch', code });
  assert.ok(db.t.shed_seats.some(s => s.code === rm.body.code && s.user_id === st().state.seats[2]));
});

test('idle players: the computer plays their go after 90s, takes the seat after 3, leavers finish last', async () => {
  const db = new FakeDb();
  const code = await lobby(db, 3);
  await handle(db, 'u1', { op: 'start', code });
  for (const u of ['u1', 'u2', 'u3']) await handle(db, u, { op: 'act', code, action: { type: 'ready' } });
  const st = () => db.t.shed_games.find(x => x.code === code);
  // a human's turn: a nudge before 90s does nothing
  assert.equal((await handle(db, 'u1', { op: 'nudge', code })).body.moved, false);
  // u3 leaves: computer plays u3 from now on
  assert.equal((await handle(db, 'u3', { op: 'leave_game', code })).status, 200);
  assert.deepEqual(st().state.left, [2]);
  assert.equal((await handle(db, 'u3', { op: 'act', code, action: { type: 'pickup' } })).status, 400);
  // the remaining two time out every go; the computer finishes the game for everyone
  let guard = 0;
  while (st().state.phase !== 'over' && guard++ < 3000) {
    st().updated_at = new Date(Date.now() - 100000).toISOString();
    await handle(db, 'u1', { op: 'nudge', code });
  }
  assert.equal(st().state.phase, 'over');
  const res = db.t.shed_results.filter(r => r.code === code);
  const last = res.filter(r => r.place === 3)[0];
  assert.ok(st().state.left.includes(st().state.seats.indexOf(last.user_id)), 'a leaver finished last');
  // nobody left: leaving ends the game
  const c2 = await lobby(db, 2);
  await handle(db, 'u1', { op: 'start', code: c2 });
  await handle(db, 'u1', { op: 'leave_game', code: c2 });
  await handle(db, 'u2', { op: 'leave_game', code: c2 });
  assert.equal(db.t.shed_tables.find(t => t.code === c2).status, 'over');
});

test('update needed: an app older than the server asks to update; current and pre-check clients play on', async () => {
  const db = new FakeDb();
  const old = await handle(db, 'u1', { op: 'peek', code: 'ZZZZZ', v: MIN_PROTO - 1 });
  assert.equal(old.status, 426);
  assert.match(old.body.error, /new version of Shiphead/);
  assert.equal(old.body.update, true);
  assert.notEqual((await handle(db, 'u1', { op: 'peek', code: 'ZZZZZ', v: MIN_PROTO })).status, 426);
  assert.notEqual((await handle(db, 'u1', { op: 'peek', code: 'ZZZZZ' })).status, 426);
  assert.notEqual((await handle(db, 'u1', { op: 'delete_me', confirm: 'DELETE', v: 0 })).status, 426, 'deleting your data always works');
  assert.equal(require('../src/online.js').PROTO >= MIN_PROTO, true, 'this build can play the live server');
});

test('save your progress: put, get, size cap, marketing record, no name needed', async () => {
  const db = new FakeDb();
  assert.equal((await handle(db, 'u9', { op: 'save_get' })).body.save, null);
  assert.equal((await handle(db, 'u9', { op: 'save_put', data: [] })).status, 400);
  assert.equal((await handle(db, 'u9', { op: 'save_put', data: { big: 'x'.repeat(300000) } })).status, 400);
  assert.equal((await handle(db, 'u9', { op: 'save_put', data: { 'ms.profiles': '{"list":[]}', 'ms.online.session': 'local', 'ms.fb': 'device', 'ms.future': 'unknown' } })).status, 200);
  assert.deepEqual(Object.keys(db.t.shed_saves[0].data), ['ms.profiles']);
  db.t.shed_saves[0].data['ms.fb'] = 'legacy';
  const g = await handle(db, 'u9', { op: 'save_get' });
  assert.deepEqual(g.body.save, { 'ms.profiles': '{"list":[]}' });
  assert.equal((await handle(db, 'u8', { op: 'save_get' })).body.save, null, 'saves are per account');
  const m = await handle(db, 'u9', { op: 'marketing', on: 'yes', wording: 'Send me news' });
  assert.equal(m.body.marketing, false, 'only a real true counts as a yes');
  await handle(db, 'u9', { op: 'marketing', on: true, wording: 'Send me news' });
  assert.equal(db.t.shed_consents.find(r => r.user_id === 'u9').marketing, true);
  assert.equal(db.t.shed_consents.find(r => r.user_id === 'u9').wording, 'Send me news');
});

// Last-card hold (9 Dec): the final face-down card is recognised only when two players are left, the draw pile is empty
// and that card is the player's last one.
test('finalFlipOn: only the last face-down card with two players left and an empty draw pile', () => {
  const T = require('../server/table.js');
  const card = (id) => ({ id, rank: 5, suit: 'S' });
  const g = { phase: 'play', draw: [], players: [
    { hand: [], up: [], down: [card('a')], out: false },
    { hand: [card('x')], up: [], down: [card('y')], out: false },
  ] };
  assert.equal(T.finalFlipOn(g, 0, 'a'), true);
  assert.equal(T.finalFlipOn(g, 0, 'zz'), false);
  assert.equal(T.finalFlipOn(Object.assign({}, g, { draw: [card('d')] }), 0, 'a'), false);
  assert.equal(T.finalFlipOn(Object.assign({}, g, { players: [g.players[0], Object.assign({}, g.players[1], { out: true })] }), 0, 'a'), false);
});

test('a late blind tap never plays on the next turn, even when the same card is still legal',async()=>{
  const db=new FakeDb(), code=await lobby(db,2);
  await handle(db,'u1',{op:'start',code});
  const row=db.t.shed_games[0], g=row.state;
  g.phase='play'; g.turn=0; g.draw=[]; g.pile=[]; g.rules.blindFollow=true; g.openingRank=null;
  for(const p of g.players){p.hand=[];p.up=[];}
  g.players[0].down=[{id:1,rank:'9',suit:'H'},{id:2,rank:'9',suit:'S'}];
  g.players[1].down=[{id:3,rank:'4',suit:'S'},{id:4,rank:'Q',suit:'C'}];
  const flip=(uid,id,version)=>handle(db,uid,{op:'act',code,version,action:{type:'blind',id}});
  const first=await flip('u1',1,row.version);
  assert.equal(first.status,200);
  const version=first.body.version;
  const win=await flip('u2',3,version);
  assert.equal(win.status,200);
  assert.equal(win.body.view.turn,0);
  assert.equal(win.body.view.players[1].hand.length,2);
  assert.deepEqual(win.body.view.players[0].down,[null]);
  assert.equal((await flip('u1',2,version)).status,409);
  assert.equal(db.t.shed_games[0].state.players[0].down.length,1);
  assert.equal((await flip('u1',2,version+1)).status,200);
});
test('a game action is sent once on conflict and carries the revision at tap time', async()=>{
  const Online=require('../src/online.js');
  const calls=[];
  const c=new Online.Client({call:async b=>{calls.push(b);return {status:409,body:{error:'Out of date, try again'}};}});
  await assert.rejects(c.act({type:'blind',id:5},12),/Out of date/);
  assert.deepEqual(calls.map(b=>b.version),[12]);
});

test('backup versions protect the first save and stop a stale phone replacing wins', async () => {
  const db = new FakeDb();
  const put = (expected, wins) => handle(db,'u1',{op:'save_put',expected,data:{'ms.profiles':JSON.stringify({wins})}});
  const first = await put(null,1);
  assert.equal(first.status,200);
  assert.equal((await put(null,0)).status,409);
  const next = await put(first.body.at,2);
  assert.equal(next.status,200);
  assert.notEqual(first.body.at,next.body.at);
  assert.equal((await put(first.body.at,0)).status,409);
  const {body} = await handle(db,'u1',{op:'save_get'});
  assert.equal(JSON.parse(body.save['ms.profiles']).wins,2);
  assert.equal(body.at,next.body.at);
});

test('five-seat rival records survive the database row limit and never return a partial page', async () => {
  const db = new FakeDb();
  const ids=['me','a','b','c','d'];
  for(let i=0;i<1201;i++) ids.forEach((user_id,k)=>db.t.shed_results.push({code:String(i),user_id,players:5,place:k+1,finished_at:i}));
  const from=db.from.bind(db);
  let calls=0, fail=false;
  db.from=name=>{
    const q=from(name);
    if(name==='shed_results') {
      const run=q.run.bind(q);
      q.run=()=>{
        if(fail && ++calls===3) return {data:null,error:{message:'offline'}};
        const r=run();
        r.data=r.data.slice(0,1000);
        return r;
      };
    }
    return q;
  };
  const request=()=>handle(db,'me',{op:'h2h',with:ids.slice(1)});
  const scores=(await request()).body.h2h;
  for(const id of ids.slice(1)) assert.equal(scores[id].w,1201);
  fail=true;
  assert.equal((await request()).status,503);
});

test('three games and a fourth a week later survive a rename for both accounts', async () => {
  const db = new FakeDb();
  for (const uid of ['matt', 'tali']) await handle(db, uid, {op:'profile',name:uid});
  for (let i=0; i<4; i++) {
    if (i===3) await handle(db,'tali',{op:'profile',name:'NewName'});
    for (const [k,user_id] of ['matt','tali'].entries()) {
      db.t.shed_results.push({code:'ROOM'+i,user_id,players:2,place:i===3?2-k:k+1,finished_at:i===3?604800:0});
    }
  }
  assert.equal(db.t.shed_profiles.find(x=>x.id==='tali').name,'NewName');
  const score=async (uid,id)=>(await handle(db,uid,{op:'h2h',with:[id]})).body.h2h[id];
  assert.deepEqual(await score('matt','tali'),{name:'NewName',n:4,w:3,l:1,meRb:1,theyRb:3});
  assert.deepEqual(await score('tali','matt'),{name:'matt',n:4,w:1,l:3,meRb:3,theyRb:1});
});

test('first-place highlights use the actual cards at the winning move', () => {
  for(const kind of ['close','sweep','ordinary']) {
    const g=Shed.newGame({players:3,seed:5});
    g.phase='play';g.draw=[];g.turn=0;
    const [me,rival]=g.players;
    me.hand=[];me.up=[];me.down.length=1;
    if(kind!=='sweep') rival.up.pop();
    if(kind==='close') {rival.hand=[];rival.up=[];rival.down.length=1;}
    if(kind==='ordinary') {me.hand=me.down;me.down=[];}
    const result=kind==='ordinary'?Shed.play(g,0,[me.hand[0].id]):Shed.playBlind(g,0,me.down[0].id);
    assert.ok(result.ok);
    assert.equal(g.winner,0);
    rival.down=[];rival.up=[];
    assert.deepEqual(g.finishStats,{blind:kind!=='ordinary',close:kind==='close',sweep:kind==='sweep'});
  }
});
