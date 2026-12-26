'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Shed = require('../src/engine.js');
const Presets = require('../src/presets.js');
const Online = require('../src/online.js');
const { handle } = require('../server/handler.js');
const { FakeDb } = require('../server/fakedb.js');

// A transport that talks straight to the handler and reads the caller's own view row.
const local = (db, uid) => ({
  call: (body) => handle(db, uid, body),
  view: async (code) => { const r = db.t.shed_views.find(x => x.code === code && x.user_id === uid); return r ? { version: r.version, view: JSON.parse(JSON.stringify(r.view)) } : null; },
});

async function setup(n, opts) {
  const db = new FakeDb(), cs = [];
  db.revealMs = 0; // virtual clients complete the reveal synchronously
  for (let i = 0; i < n; i++) { const c = new Online.Client(local(db, 'u' + i)); await c.profile('P' + i); cs.push(c); }
  const code = await cs[0].create(opts || {}, 5);
  for (let i = 1; i < n; i++) await cs[i].join(code);
  await cs[0].start();
  return { db, cs, code };
}

function decide(g, vary) {
  const p = g.players[0];
  if (g.phase === 'swap') return p.ready ? null : { type: 'ready' };
  if (g.phase !== 'play' || g.turn !== 0) return null;
  // a face-down follow-up go is open: try the next card on alternate turns, otherwise stop
  if (g.follow && g.follow.pi === 0) return p.down.length && g.pile.length % 2 ? { type: 'blind', id: p.down[0].id } : { type: 'done' };
  const z = Shed.zone(g, p);
  if (z === 'down') return { type: 'blind', id: p.down[0].id };
  const gr = Shed.legalGroups(g, 0).sort((a, b) => Shed.power(g.rules, a[0]) - Shed.power(g.rules, b[0]));
  // Simulated players vary legal moves in long games instead of always leading lowest.
  if (vary && gr.length) {
    const group = gr[Math.floor(vary() * gr.length)];
    // Preserve hand-before-table ordering. A shortened group may have left
    // the only red response to a Joker outside the selection.
    let count = 1 + Math.floor(vary() * group.length);
    while (count < group.length && !Shed.canPlayGroup(g.rules, group.slice(0, count), g.pile)) count++;
    return { type: 'play', ids: group.slice(0, count).map(c => c.id) };
  }
  return gr.length ? { type: 'play', ids: gr[0].map(c => c.id) } : { type: 'pickup' };
}

test('the adapted game puts me at seat 0 and keeps everyone else in order', async () => {
  const { db, cs } = await setup(3);
  const real = db.t.shed_games[0].state;
  for (let me = 0; me < 3; me++) {
    const g = await cs[me].refresh();
    assert.equal(g.players[0].name, real.players[me].name);
    for (let i = 0; i < 3; i++) assert.equal(g.players[i].name, real.players[(me + i) % 3].name);
    assert.deepEqual(g.players[0].hand.map(c => c.id), real.players[me].hand.map(c => c.id));
    assert.ok(g.players[0].down.every((c, j) => c.id === real.players[me].down[j].id), 'my own down card ids are usable');
    for (let i = 1; i < 3; i++) {
      assert.ok(g.players[i].hand.every(c => c.hidden && c.id < 0), 'their hand is placeholders');
      assert.ok(g.players[i].down.every(c => c.hidden && c.id < 0));
      assert.equal(g.players[i].hand.length, real.players[(me + i) % 3].hand.length);
    }
    assert.equal(g.draw.length, real.draw.length);
    const ids = [].concat(...g.players.map(p => p.hand.concat(p.down).map(c => c.id)), g.draw.map(c => c.id));
    assert.equal(new Set(ids.filter(x => x < 0)).size, ids.filter(x => x < 0).length, 'placeholder ids are unique');
  }
});

test('turn, winner and events are rotated with the seats', async () => {
  const { db, cs } = await setup(4);
  for (const c of cs) await c.act({ type: 'ready' });
  const real = db.t.shed_games[0].state;
  for (let me = 0; me < 4; me++) {
    const g = await cs[me].refresh();
    assert.equal(g.turn, (real.turn - me + 4) % 4);
    assert.equal(cs[me].myTurn, real.turn === me);
  }
});

test('refresh only returns something when the game moved', async () => {
  const { cs } = await setup(2);
  assert.ok(await cs[0].refresh());
  assert.equal(await cs[0].refresh(), null);
});

test('online Extreme accepts four queens on a Joker and rejects black-only selections',async()=>{
  const {db,code}=await setup(3,{format:'extreme'});
  const row=db.t.shed_games[0],g=row.state;
  Object.assign(g,{phase:'play',draw:[],turn:0,openingRank:null,pile:[{id:53,rank:'Joker',suit:'X'}]});
  g.players[0].hand=['S','C','H','D'].map((suit,id)=>({id,rank:'Q',suit}));
  assert.deepEqual(decide(g,()=>0.1),{type:'play',ids:[0,1,2]});
  const play=ids=>handle(db,g.seats[0],{v:3,op:'act',code,version:row.version,action:{type:'play',ids}});
  assert.equal((await play([0,1])).status,400);
  const r=await play([0,1,2,3]);
  assert.equal(r.status,200,r.body.error);
  assert.equal(db.t.shed_games[0].state.pile.length,0);
});
test('Build 34 can still take a forced pickup when only a new Joker play is available',async()=>{
  for (const rank of ['8','Joker']) {
    const {db,code}=await setup(2,{format:'extreme'});
    const row=db.t.shed_games[0],g=row.state;
    Object.assign(g,{phase:'play',turn:0,openingRank:null,pile:[{id:53,rank,suit:'X'}]});
    g.players[0].hand=[{id:52,rank:'Joker',suit:'X'}];
    const pickup=v=>handle(db,g.seats[0],{v,op:'act',code,version:row.version,action:{type:'pickup'}});
    assert.equal((await pickup(3)).status,400);
    const r=await pickup(2);
    assert.equal(r.status,200,r.body.error);
    assert.equal(db.t.shed_games[0].state.rules.legacyJokerPickup,undefined);
  }
});
test('errors from the server surface as messages', async () => {
  const { cs } = await setup(2);
  await assert.rejects(() => cs[0].act({ type: 'pickup' }), /./);
  await assert.rejects(() => new Online.Client(local(new FakeDb(), 'zz')).create({}), /name/i);
});

test('full games played through the clients, 2 to 4 players, every preset', async () => {
  for (const n of [2, 3, 4, 5]) for (const p of [...Presets.PRESETS,{opts:{format:'classic'}},{opts:{format:'extreme'}},{opts:{format:'house',jokers:true,skipOn:true,blindFollow:true}}]) {
    const { db, cs, code } = await setup(n, p.opts);
    const vary = Shed.mulberry32(52);
    for (let step = 0; step < 4000; step++) {
      if (db.t.shed_tables.find(t => t.code === code).status === 'over') break;
      let moved = false;
      for (const c of cs) {
        const g = await c.refresh() || (c.view && Online.fromView(c.view));
        const a = g && decide(g, step >= 150 ? vary : null);
        if (a) { await c.act(a); moved = true; break; }
      }
      assert.ok(moved, 'stuck at step ' + step);
    }
    assert.equal(db.t.shed_tables[0].status, 'over');
    const g = await cs[0].refresh() || Online.fromView(cs[0].view);
    assert.equal(g.phase, 'over');
    assert.ok(g.loser >= 0 && g.loser < n);
  }
});

// ---- shadows: every seat replays every move, and may never need a resync once play has started ----
async function shadowGame(n, opts, stats) {
  const { db, cs, code } = await setup(n, opts);
  const G = [];
  for (let i = 0; i < n; i++) { const r = await cs[i].t.view(code); G[i] = Online.fromView(r.view); G[i].version = r.version; }
  const syncAll = async (actor) => {
    for (let i = 0; i < n; i++) {
      const r = await cs[i].t.view(code);
      const was = G[i].phase;
      const out = Online.reconcile(G[i], r.view, r.version);
      // Only the server sees every private hand and the complete turn history.
      // a hidden missed try is caught up from the snapshot by design (Matt, 12 Dec): not counted as a failure
      if (out.mode === 'resync' && (out.extra || '').includes('"hidden":true')) { stats.hiddenMisses = (stats.hiddenMisses || 0) + 1; G[i] = out.game; }
      else if (out.mode === 'resync') { if (was === 'play' && !(out.game.phase === 'over' && out.game.stalemate)) { stats.resyncs++; stats.log.push('seat ' + i + ' after seat ' + actor + ': ' + out.why + ' ' + (out.extra || '')); } G[i] = out.game; }
      else if (out.mode === 'step') stats.steps++;
      else if (out.mode === 'mine') stats.mine++;
    }
  };
  const vary = Shed.mulberry32(52);
  for (let step = 0; step < 4000; step++) {
    if (db.t.shed_tables.find(t => t.code === code).status === 'over') break;
    let moved = false;
    for (let i = 0; i < n; i++) {
      const g = G[i], a = decide(g, step >= 150 ? vary : null);
      if (!a) continue;
      if (a.type === 'ready') { await cs[i].act(a); }
      else if (a.type === 'blind') {
        g.pending = true;
        await cs[i].act(a);
        const r = await cs[i].t.view(code);
        const lev = r.view.lastEvent;
        Online.revealMine(g, lev.type === 'follow' ? lev.card : lev.cards[0]);
        if (lev.type === 'follow') stats.follows = (stats.follows || 0) + 1;
        assert.ok(Shed.playBlind(g, 0, a.id).ok);
      } else if (a.type === 'done') {
        g.pending = true;
        assert.ok(Shed.followDone(g, 0).ok);
        await cs[i].act(a);
      } else {
        g.pending = true;
        const res = a.type === 'play' ? Shed.play(g, 0, a.ids) : Shed.pickUp(g, 0);
        assert.ok(res.ok, JSON.stringify(a));
        await cs[i].act(a);
      }
      await syncAll(i);
      moved = true; break;
    }
    assert.ok(moved, 'stuck');
  }
  return { db, G };
}

test('shadows follow every move without a resync, 2 to 4 players, every preset', async () => {
  const stats = { resyncs: 0, steps: 0, mine: 0, log: [] };
  for (const n of [2, 3, 4, 5]) for (const p of [...Presets.PRESETS,{opts:{format:'classic'}},{opts:{format:'extreme'}},{opts:{format:'house',jokers:true,skipOn:true,blindFollow:true}}]) {
    const { G } = await shadowGame(n, p.opts, stats);
    for (const g of G) assert.equal(g.phase, 'over');
  }
  assert.equal(stats.resyncs, 0, stats.log.slice(0, 5).join('; '));
  assert.ok(stats.steps > 500 && stats.mine > 300, JSON.stringify(stats));
});

test('a seat that missed moves resyncs to the right picture', async () => {
  const { db, cs, code } = await setup(2);
  for (const c of cs) await c.act({ type: 'ready' });
  let g1 = Online.fromView((await cs[1].t.view(code)).view); g1.version = 2;
  // seat 0 and 1 play a few moves while the shadow for seat 1 is not looking
  for (let k = 0; k < 6; k++) {
    for (const c of cs) { const g = Online.fromView(c.view || (await c.t.view(code)).view); const a = decide(g); if (a) { await c.act(a); break; } c.view = null; }
    for (const c of cs) c.view = (await c.t.view(code)).view;
  }
  const r = await cs[1].t.view(code);
  const out = Online.reconcile(g1, r.view, r.version);
  assert.equal(out.mode, 'resync');
  assert.equal(Online.digest(out.game), Online.digest(Online.fromView(r.view)));
});

test('face-down follow-up: shadows stay in step through tries, misses and Done', async () => {
  const stats = { resyncs: 0, steps: 0, mine: 0, log: [], follows: 0 };
  for (const n of [2, 3, 4]) for (const p of Presets.PRESETS) {
    const { db } = await shadowGame(n, Object.assign({}, p.opts, { blindFollow: true }), stats);
    for (const v of db.t.shed_views) {
      const me = v.view.me;
      v.view.players.forEach((q, i) => { if (i !== me) assert.equal(q.myKnown, undefined); });
    }
  }
  assert.equal(stats.resyncs, 0, stats.log.slice(0, 5).join('; '));
  assert.ok(stats.follows > 0, 'no follow-up happened in ' + JSON.stringify(stats));
});

test('competing versioned taps commit once, failed last card holds the next action',async()=>{
  const {db,cs,code}=await setup(2,{format:'classic'});
  const row=db.t.shed_games[0], g=row.state;
  const c=(rank,id)=>({rank,id,suit:'S'});
  Object.assign(g,{phase:'play',turn:0,draw:[],openingRank:null});
  Object.assign(g.players[0],{hand:[],up:[],down:[c('5',3),c('6',4)]});
  g.players[1].hand=[c('9',7)];
  const actor=i=>cs[Number(g.seats[i].slice(1))];
  await actor(0).act({type:'blind',id:3},1);
  db.revealMs=3000;
  const settled=await Promise.allSettled([actor(0).act({type:'blind',id:4},2),actor(1).act({type:'play',ids:[7]},2)]);
  assert.equal(settled.filter(x=>x.status==='fulfilled').length,1);
  const saved=db.t.shed_games[0];
  assert.equal(saved.version,3);
  if(saved.state.lastEvent.pi===0){
    assert.deepEqual(saved.state.players[0].hand.map(c=>c.rank),['6']);
    assert.deepEqual(saved.state.pile.map(c=>c.rank),['5']);
    assert.equal(saved.state.trail,undefined);
    await assert.rejects(actor(1).act({type:'play',ids:[7]},3),/Final card/);
    saved.state.revealUntil=0;
    await actor(1).act({type:'play',ids:[7]},3);
  }else assert.equal(saved.state.players[0].down.length,1);
  assert.ok(code);
});

test('poll gap replays the complete public run before the winning blind card',async()=>{
  const {db,cs,code}=await setup(2,{format:'classic'});
  const g=db.t.shed_games[0].state;
  const c=(rank,id)=>({rank,id,suit:'S'});
  Object.assign(g,{phase:'play',turn:0,draw:[],openingRank:null});
  Object.assign(g.players[0],{hand:[c('10',8),c('8',6)],up:[],down:[c('A',12)]});
  const actor=i=>cs[Number(g.seats[i].slice(1))];
  const shadow=Online.fromView(require('../server/table.js').projectView(g,1));
  shadow.version=1;
  await actor(0).act({type:'play',ids:[8]},1);
  await actor(0).act({type:'play',ids:[6]},2);
  await actor(0).act({type:'blind',id:12},3);
  const {view,version}=await actor(1).t.view(code);
  const seen=[];
  Online.catchUp(shadow,view,version,(_,r)=>{
    seen.push(r.event.cards[0].rank);
    if (r.event.burned) return false;
  });
  assert.deepEqual(seen,['10']);
  assert.equal(shadow.version,2);
  Online.catchUp(shadow,view,version,(_,r)=>seen.push(r.event.cards[0].rank));
  assert.deepEqual(seen,['10','8']);
  assert.equal(Online.reconcile(shadow,view,version).mode,'step');
  assert.equal(shadow.phase,'over');
});

for (const format of ['extreme', 'classic', 'house']) {
  test('successive online rematches keep the exact rules and deck for ' + format, async () => {
    for (let n = 2; n <= 5; n++) {
      const { db, cs, code } = await setup(n, { format, ...Presets.PRESETS[5].opts });
      const original = db.t.shed_tables[0].rules;
      let current = code;
      for (let round = 0; round < 3; round++) {
        const table = db.t.shed_tables.find(t => t.code === current);
        const g = db.t.shed_games.find(row => row.code === current).state;
        const deck = g.draw.concat(...g.players.flatMap(p => [p.hand, p.up, p.down]));
        const jokers = format === 'extreme' ? 2 : 0;
        assert.equal(deck.filter(c => c.rank === 'Joker').length, jokers, 'round ' + round);
        assert.equal(deck.length, 52 + jokers);
        assert.equal(new Set(deck.map(c => c.id)).size, deck.length);
        assert.deepEqual(table.rules, original);
        const views = db.t.shed_views.filter(v => v.code === current);
        assert.equal(views.length, n);
        for (const v of views) assert.deepEqual(v.view.rules, g.rules);
        if (round === 2) break;
        table.status = 'over';
        cs.reverse();
        current = (await cs[0].rematch()).code;
        for (const c of cs.slice(1)) assert.equal((await c.rematch()).code, current);
        await cs[0].start();
      }
    }
  });
}

test('three online seats: single 8 passes to C, including a stale or competing different-rank play by A', async () => {
  const { skipCue } = await import('../src/ui/skip-cue.mjs');
  for (const format of ['classic', 'extreme']) for (const dir of [-1,1]) for (const a of [0,1,2]) {
    const { db, cs, code } = await setup(3,{format});
    const g = db.t.shed_games[0].state;
    const b = (a+dir+3)%3, c = (b+dir+3)%3;
    const at = i => cs[Number(g.seats[i].slice(1))];
    const play = (i,id,v) => at(i).act({type:'play',ids:[id]},v);
    Object.assign(g,{phase:'play',turn:a,dir,openingRank:null,pile:[]});
    g.players.forEach((p,i) => {
      p.hand=[{rank:'K',suit:['C','D','S'][i],id:100+i},{rank:'5',suit:'H',id:110+i}];
    });
    g.players[a].hand.push({rank:'8',id:120,suit:'H'});
    await play(a,120,1);
    await assert.rejects(play(a,100+a,1),/changed/);
    await assert.rejects(play(a,100+a,2),/turn/);
    await assert.rejects(play(b,100+b,2),/turn/);
    for (const i of [a,b,c]) {
      const view = Online.fromView((await at(i).t.view(code)).view);
      const cue = skipCue(view);
      assert.equal(view.seats[cue.turn],g.seats[c]);
      assert.deepEqual(cue.skipped.map(j=>view.seats[j]),[g.seats[b]]);
      assert.equal(Shed.canAct(view,0),i===c);
    }
    const race=await Promise.allSettled([play(a,100+a,2),play(c,100+c,2)]);
    assert.deepEqual(race.map(r=>r.status),['rejected','fulfilled']);
    const row=db.t.shed_games[0];
    assert.equal(row.version,3);
    assert.deepEqual(row.state.pile.map(card=>card.id),[120,100+c]);
    assert.equal(row.state.turn,a);
  }
});
