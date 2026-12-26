// Headless check of online play in the real page. The page is one seat; bots in node are the others.
// The server code and an in-memory database run in node, bridged into the page as its transport.
// Usage: node tools/online-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const shots = process.env.SHOTS || require('node:os').tmpdir();
const assert = require('node:assert/strict');
const Shed = require('../src/engine.js');
const Online = require('../src/online.js');
const { handle } = require('../server/handler.js');
const { FakeDb, lobbyOf, mineOf, chatOf } = require('../server/fakedb.js');

// The simulated seats vary their choice when the same visible cards recur.
function decide(g, seen) {
  const p = g.players[0];
  if (g.phase === 'swap') return p.ready ? null : { type: 'ready' };
  if (g.phase !== 'play' || g.turn !== 0) return null;
  const z = Shed.zone(g, p);
  if (z === 'down') return { type: 'blind', id: p.down[0].id };
  const gr = Shed.legalGroups(g, 0).sort((a, b) => Shed.power(g.rules, a[0]) - Shed.power(g.rules, b[0]));
  if (!gr.length) return { type: 'pickup' };
  const key = [g.pile,p.hand,p.up].map(cards => cards.map(c=>c.id).join(',')).join('|');
  const visit = seen.get(key) || 0;
  seen.set(key,visit+1);
  return { type:'play', ids:gr[visit % gr.length].map(c=>c.id) };
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 420, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const db = new FakeDb();
  const rematchTest = process.argv.includes('--rematch');
  let failLeave = false, starts = 0, missingHand = false;
  db.revealMs=0; // test clock
  let beforePlay, rejectBurn=false, holdPlay, holdBlind, blindCalls=0;
  const view = (uid, code) => { const r = db.t.shed_views.find(x => x.code === code && x.user_id === uid); return r ? { version: r.version, view: JSON.parse(JSON.stringify(r.view)) } : null; };
  await page.exposeFunction('__bridge', async (op, arg) => {
    if (op === 'call') {
      if (arg.op === 'leave' && failLeave) { failLeave = false; throw new Error('Network interrupted'); }
      if (arg.op === 'start') starts++;
      if (arg.op === 'act' && arg.action.type === 'blind') blindCalls++;
      if (holdBlind && arg.op === 'act' && arg.action.type === 'blind') await holdBlind;
      if (beforePlay && arg.op === 'act' && arg.action.type === 'play') await beforePlay;
      if (rejectBurn && arg.op === 'act' && arg.action.type === 'play') {
        rejectBurn=false;
        throw new Error('table changed');
      }
      const result = await handle(db, 'ui', arg);
      if (holdPlay && arg.op === 'act' && arg.action.type === 'play') await holdPlay;
      return result;
    }
    if (op === 'view' && missingHand) { missingHand = false; return null; }
    if (op === 'view') return view('ui', arg);
    if (op === 'lobby') return lobbyOf(db, arg);
    if (op === 'mine') return mineOf(db, 'ui');
    if (op === 'chat') return chatOf(db, arg.code, arg.after);
    if (op === 'chatHead') { const c = chatOf(db, arg, 0); return c.length ? c[c.length - 1].id : 0; }
  });
  // --motion exercises the real deal and a mid-match reconnect in one room.
  const motion = process.argv.includes('--motion');
  await page.evaluateOnNewDocument(realTime => {
    window.__MS_FAST = !realTime;
    if (realTime) {
      window.__dealt = 0;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(...args) {
        const a = animate.apply(this,args);
        queueMicrotask(() => { if (a.id === 'deal') window.__dealt++; });
        return a;
      };
    }
    if (!sessionStorage.getItem('kept')) { localStorage.clear(); sessionStorage.setItem('kept', '1'); }
    window.__MS_TRANSPORT = { uid: 'ui', call: b => window.__bridge('call', b), view: c => window.__bridge('view', c), lobby: c => window.__bridge('lobby', c), mine: () => window.__bridge('mine'), chat: (code, after) => window.__bridge('chat', { code, after }), chatHead: c => window.__bridge('chatHead', c) };
  }, motion);
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, ...a) => { for (let i = 0; i < 600; i++) { if (await ev(fn, ...a)) return; await wait(20); } throw new Error('timeout: ' + label); };
  const text = sel => ev(s => (document.querySelector(s) || {}).textContent || '', sel);
  const click = sel => ev(s => document.querySelector(s).click(), sel);
  const steps = [];
  const ok = n => { steps.push(n); console.log('ok  ' + n); };

  async function makeBots(n) {
    const bots = [];
    for (let i = 0; i < n; i++) {
      const uid = 'bot' + i;
      const c = new Online.Client({ call: b => handle(db, uid, b), view: async code => view(uid, code), lobby: async code => lobbyOf(db, code) });
      await c.profile('Bot' + (i + 1));
      bots.push({ uid, c, seen:new Map() });
    }
    return bots;
  }
  async function botsMove(bots, code) {
    // a human opponent is slower than a bot: let the page catch up first, or it would have to resync
    const v = view('ui', code);
    if (v && !(await ev(x => !window.__ms.game() || window.__ms.game().version >= x, v.version))) return 'wait';
    for (const b of bots) {
      const r = view(b.uid, code);
      if (!r) continue;
      const a = decide(Online.fromView(r.view),b.seen);
      if (a) {
        const result = await handle(db, b.uid, { op: 'act', code, action: a });
        assert.equal(result.status, 200, JSON.stringify({ a, error: result.body.error }));
        return true;
      }
    }
    return false;
  }
  const cardCount = () => ev(() => document.querySelectorAll('#cards .card').length);
  const uiMove = () => ev(() => {
    const g = window.__ms.game(), ui = window.__ms.ui();
    if (g.phase === 'swap') { if (!ui.busy && !ui.intro) { document.querySelector('#bReady').click(); return 'ready'; } return null; }
    if (g.phase !== 'play' || g.turn !== 0 || ui.busy || ui.intro) return null;
    const me = g.players[0];
    if (!me.hand.length && !me.up.length) { const c = me.down[0]; document.querySelector('#cards .card[data-id="' + c.id + '"]').click(); return 'blind'; }
    const gr = window.Shed.legalGroups(g, 0).sort((a, b) => window.Shed.power(g.rules, a[0]) - window.Shed.power(g.rules, b[0]));
    if (!gr.length) {
      if (!me.hand.length && me.up.length) {
        document.querySelector('#cards .card[data-id="' + me.up.at(-1).id + '"]').click();
      } else document.querySelector('#bPick').click();
      return 'pickup';
    }
    const seen = window.__boardVisits ||= new Map();
    const key = [g.pile,me.hand,me.up].map(cards=>cards.map(c=>c.id).join(',')).join('|');
    const visit = seen.get(key) || 0;
    seen.set(key,visit+1);
    const ids = gr[visit % gr.length].map(c => c.id);
    const el = id => document.querySelector('#cards .card[data-id="' + id + '"]');
    for (const id of ids) el(id).click();
    document.querySelector('#bPlay').click();
    return 'play';
  });

  async function scenario(label, nBots, settings, reloadAt) {
    await until(() => window.__ms && window.__ms.game() && !window.__ms.ui().busy, 'game ready');
    await ev(s => { window.__boardVisits = new Map(); window.__ms.setSettings({format:'house',...s}); }, settings);
    if (motion) {
      await until(() => !!document.querySelector('#skipNickname, #hOnline'), 'first launch');
      await ev(() => document.querySelector('#skipNickname')?.click());
      await until(() => !!document.querySelector('#hOnline') && !document.querySelector('#boot'), 'home online action');
      await click('#hOnline');
    } else {
      await click('#bNew');
      await until(() => !!document.querySelector('#mode'), 'setup sheet');
      await click('#mode button[data-m="online"]');
      await click('#rNew');
    }
    await until(() => !!document.querySelector('#olMake'), 'online sheet');
    const me = await ev(() => ({ name: document.querySelector('#olMeName').textContent, editHidden: document.querySelector('#olEditBox').classList.contains('hidden'), make: !document.querySelector('#olMake').disabled }));
    assert.ok(me.name.length > 1 && me.editHidden && me.make, JSON.stringify(me));
    ok(label + ': online sheet opens ready to go as "' + me.name + '", name editor folded away');
    await ev(() => { document.querySelector('#olName').value = 'Matt'; });
    if(process.argv.includes('--races')) await ev(()=>{
      window.Capacitor={isNativePlatform:()=>true,Plugins:{ShipNative:{shareInvite:async ({text})=>{window.invite=text;}}}};
    });
    if (rematchTest) {
      await click('#olMake');
      await until(() => !!document.querySelector('#olLeave'), 'temporary lobby');
      failLeave = true;
      await click('#olLeave');
      await until(() => document.querySelector('#olLeave')?.textContent === 'Retry leave', 'leave retry');
      assert.equal(mineOf(db,'ui').length,1);
      await click('#olLeave');
      await until(() => !!document.querySelector('#olMake'), 'confirmed leave');
      assert.equal(mineOf(db,'ui').length,0);
      ok('Interrupted leave keeps the lobby open until a retry succeeds');
    }
    await click('#olMake');
    await until(() => /Table [A-Z2-9]{5}/.test(document.querySelector('.sheet h2').textContent), 'waiting room');
    const code = (await text('.sheet h2')).replace('Table ', '').trim();
    assert.equal(await ev(() => document.querySelector('#olStart').disabled), true);
    ok(label + ': table ' + code + ' made, Start locked while alone');
    const inv = await ev(() => ({ wa: document.querySelector('#olWa').getAttribute('href'), copy: !!document.querySelector('#olCopy') }));
    if(process.argv.includes('--races')){
      assert.equal(inv.wa,null);
      await click('#olWa');
      assert.ok((await ev(()=>window.invite)).includes('?join='+code));
      await ev(()=>{delete window.Capacitor;});
      ok('Native invite opens share sheet without leaving the lobby');
    } else {
    assert.match(decodeURIComponent(inv.wa), new RegExp('\\?join=' + code));
    assert.ok(inv.copy);
    assert.ok(decodeURIComponent(await ev(()=>document.querySelector('#olSms').getAttribute('href'))).includes('?join='+code));
    }
    await click('#olQr');
    assert.equal(await ev(() => !!document.querySelector('#olQrBox svg')), true);
    await click('#olQr');
    ok(label + ': invite by WhatsApp link, copy link and QR code all carry ?join=' + code);
    await wait(1800); await page.screenshot({ path: shots + '/online-lobby-' + nBots + '.png' });
    const bots = await makeBots(nBots);
    for (const b of bots) await b.c.join(code);
    await until(n => document.querySelectorAll('#olSeats .row').length === n, 'seats listed', nBots + 1);
    assert.match(await text('#olSeats'), /Matt/); assert.match(await text('#olSeats'), /Bot1/);
    await until(() => !document.querySelector('#olStart').disabled, 'start unlocked');
    assert.equal(await ev(()=>document.querySelector('#olInv').open),false);
    assert.match(await text('#olStatus'),/Bot1.*joined/);
    if (process.argv.includes('--races')) await page.screenshot({path:shots+'/joined.png'});
    ok(label + ': join confirmed by name, invite folded, Start unlocked');
    if (nBots === 1) {
      // a house rule vote in the waiting room: a bot proposes, the page sees it, votes, and the rules change
      assert.match(await text('#olRules'), /7: /);
      await bots[0].c.propose({ type: 'flag', key: 'fourBurns', value: false });
      await until(() => !!document.querySelector('#vYes'), 'vote card shown');
      assert.equal(await ev(() => document.querySelector('#olStart').disabled), true, 'Start waits for the vote');
      await click('#vYes');
      await until(() => !document.querySelector('#vYes'), 'vote settled');
      assert.match(await text('#olLast'), /^Passed/);
      assert.doesNotMatch(await text('#olRules'), /Four of a kind/);
      await until(() => !document.querySelector('#olStart').disabled, 'start unlocked after the vote');
      ok(label + ': a vote from another player showed up, passed 2 to 0, rules changed, Start unlocked');
    }
    await click('#olStart');
    await until(n => window.__ms.game().online === true && window.__ms.game().players.length === n && window.__ms.game().phase !== 'over', 'game online', nBots + 1);
    await until(() => !window.__ms.ui().intro && !window.__ms.ui().hideui, 'deal finished');
    assert.equal(await cardCount(), 52);
    if (process.argv.includes('--races')) {
      const {projectView}=require('../server/table.js');
      const row=db.t.shed_games.find(r=>r.code===code);
      const fixture=async (hands,downs,draw=[])=>{
        const state=row.state;
        let id=0;
        const cards=specs=>specs.map(s=>({id:id++,rank:s.slice(0,-1),suit:s.slice(-1)}));
        Object.assign(state,{phase:'play',turn:0,dir:1,pile:[],draw:cards(draw),lastEvent:null,follow:null,openingRank:null});
        state.rules.blindFollow=true;
        state.players.forEach((p,i)=>Object.assign(p,{hand:cards(hands[i]),down:cards(downs[i]),up:[],out:false}));
        row.version++;
        for(const v of db.t.shed_views.filter(x=>x.code===code)){
          v.version=row.version;
          v.view=projectView(state,state.seats.indexOf(v.user_id));
        }
        await ev(()=>window.__ms.remote().resync());
        return state;
      };
      const tap=id=>click('#cards [data-id="'+id+'"]');
      const settled=()=>until(()=>!window.__ms.remote().inflight&&!window.__ms.game().pending,'server reconciliation');
      let release;
      const slow=await fixture([['5H','6D','7S'],['JS']],[[],[]],['9H']);
      holdPlay=new Promise(resolve=>release=resolve);
      await tap(slow.players[0].hand[0].id);
      await until(()=>!!document.querySelector('#cards .sendingCard'),'sending highlight');
      await wait(200);
      assert.ok(await ev(()=>{
        const g=window.__ms.game(), el=document.querySelector('#cards .sendingCard');
        return !g.pile.length && g.players[0].hand.length===3 && !g.players[0].hand.some(x=>x.hidden) &&
          el?.matches(':not(.down,.tap)') && el.getBoundingClientRect().top>innerHeight*.6;
      }));
      release(); holdPlay=null;
      await settled();
      assert.ok(await ev(()=>window.__ms.game().players[0].hand.some(c=>c.rank==='9') &&
        !document.querySelector('#cards .sendingCard') && document.querySelector('#cards [data-id="0"]:not(.down) .idx b')?.textContent==='9'));
      ok('Slow play stays in hand until confirmed, then refills face up');
      const race=await fixture([['9H','9D','4C'],['JS','QS']],[[],[]]);
      await tap(race.players[0].hand[0].id);
      await tap(1); // Keep the second nine back.
      await click('#bPlay');
      await settled();
      beforePlay=new Promise(resolve=>release=resolve);
      await tap(1);
      await until(()=>window.__ms.game().pending,'held add pending');
      assert.equal(await ev(()=>window.__ms.game().pile.length),1);
      const earlier=await handle(db,bots[0].uid,{op:'act',code,version:row.version,action:{type:'play',ids:[3]}});
      assert.equal(earlier.status,200);
      release(); beforePlay=null;
      await settled();
      await until(()=>window.__ms.game().pile.at(-1)?.rank==='J','winning visible play');
      assert.ok(await ev(()=>window.__ms.game().players[0].hand.some(c=>c.id===1) &&
        !window.__ms.remote().intent && !document.querySelector('.sendingCard')));
      ok('Opponent jack beats held nine, losing card stays in hand');
      const conflict=await fixture([['10H','5D','6S'],['KS']],[[],[]],['9H']);
      rejectBurn=true;
      await tap(conflict.players[0].hand[0].id);
      await settled();
      assert.equal(rejectBurn,false);
      assert.ok(await ev(()=>window.__ms.game().players[0].hand.some(c=>c.rank==='10') &&
        !document.querySelector('.burning,.ashing') && !window.__ms.ui().clearing));
      ok('Rejected ten keeps hand and table free of burn effects');
      const burn=await fixture([['10H','5D','6S'],['JS']],[[],[]],['9H']);
      holdPlay=new Promise(resolve=>release=resolve);
      await tap(burn.players[0].hand[0].id);
      await wait(200);
      assert.equal(await ev(()=>!!document.querySelector('.burning,.ashing')),false);
      assert.equal(await ev(()=>[...document.querySelectorAll('#cards .card:not(.down)')].some(el=>!el.querySelector('.front .idx'))),false);
      release(); holdPlay=null;
      await settled();
      assert.equal(await ev(()=>document.querySelector('#cards [data-id="0"] .idx b').textContent),'9');
      ok('Delayed burn refill never exposes a blank face and receives rank 9');
      await wait(150);
      for(const held of [false,true]){
        const g=await fixture([['9H',held?'9D':'5C','6S'],['JS']],[[],[]],[held?'4H':'9D']);
        const first=g.players[0].hand[0].id;
        if(held) holdPlay=new Promise(resolve=>release=resolve);
        await tap(first);
        if(held){await tap(first+1);await click('#bPlay');}else await settled();
        if(held) await until(()=>window.__ms.game().pending,'first play sent');
        await tap(held?first+1:0);
        if(held){release();holdPlay=null;}
        await settled();
        assert.deepEqual(row.state.pile.map(c=>c.rank),['9','9']);
        assert.equal(row.state.turn,1);
        ok('Immediate second 9 from '+(held?'hand before first reply':'refill'));
      }
      await fixture([[],[]],[['9H','9D','5S'],['4H','JS']]);
      holdBlind=new Promise(resolve=>release=resolve);
      await tap(0);
      await tap(1);
      await tap(2);
      release();holdBlind=null;
      await settled();
      assert.equal(blindCalls,2);
      assert.equal(row.state.players[0].down[0].id,2);
      ok('One quick second blind tap across delayed acknowledgement, no third tap');
      await fixture([['6D'],['JS']],[['6H','5S'],['4H','9S']]);
      holdPlay=new Promise(resolve=>release=resolve);
      await tap(0);
      await until(()=>window.__ms.game().pending,'last visible six sent');
      await tap(1);
      release();holdPlay=null;
      await settled();
      assert.deepEqual(row.state.pile.map(c=>c.rank),['6','6']);
      assert.equal(row.state.players[0].down.length,1);
      ok('Blind tap after a held six survives a delayed reply');
      await fixture([[],[]],[['8H','AS','5D'],['4H','JS']]);
      assert.equal(row.state.rules.ranks['8'].effect,'skip');
      holdBlind=new Promise(resolve=>release=resolve);
      await tap(0);
      await tap(1);
      release();holdBlind=null;
      await settled();
      assert.deepEqual(row.state.pile.map(c=>c.rank),['8','A']);
      assert.equal(row.state.follow.rank,'A');
      ok('Quick second tap after a skip is a new turn, not an attempted match');
      await fixture([[],[]],[['4H','3S'],['9H','JS']]);
      holdBlind=new Promise(resolve=>release=resolve);
      await tap(0);
      await tap(1);
      release();holdBlind=null;
      await settled();
      assert.deepEqual(row.state.pile.map(c=>c.rank),['4']);
      assert.deepEqual(row.state.players[0].hand.map(c=>c.rank),['3']);
      assert.equal(row.state.turn,1);
      assert.deepEqual(await ev(()=>window.__ms.game().players[0].hand.map(c=>c.rank)),['3']);
      assert.deepEqual(await ev(()=>window.__ms.game().pile.map(c=>c.rank)),['4']);
      ok('Final 3 tried after 4 goes to hand, leaving 4 in both client and server piles');
      const next=await fixture([[],[]],[['4H','JS'],['9H','9D']]);
      next.turn=1;
      await handle(db,bots[0].uid,{op:'act',code,version:row.version,action:{type:'blind',id:2}});
      await until(()=>window.__ms.game().follow?.pi===1,'opponent blind continuation');
      await tap(0);
      await settled();
      assert.equal(row.state.players[0].hand.length,2);
      assert.equal(row.state.turn,1);
      ok('Next seat taps during opponent continuation and a failed flip collects the pile');
      blindCalls=0;
      const g=await fixture([[],[]],[['9H','9D'],['4H','JS']]);
      await tap(g.players[0].down[0].id);
      await settled();
      holdBlind=new Promise(resolve=>release=resolve);
      await tap(1);
      await until(()=>!!window.__ms.game().pending,'second blind tap sent');
      const win=await handle(db,bots[0].uid,{op:'act',code,version:row.version,action:{type:'blind',id:2}});
      assert.equal(win.status,200);
      release();holdBlind=null;
      await until(v=>window.__ms.game().version===v && !window.__ms.game().pending,'stale tap cancelled',win.body.version);
      await wait(900);
      assert.equal(blindCalls,2);
      assert.equal(row.state.players[0].down.length,1);
      assert.equal(row.state.players[1].hand.length,2);
      assert.equal(await ev(()=>window.__ms.game().players[0].down.length),1);
      ok('Other seat picked up, stale blind tap discarded without auto-playing on my next turn');
      return;
    }
    if (motion) {
      assert.equal(await ev(() => window.__dealt), 9*(1+nBots));
      assert.equal(await ev(() => document.querySelectorAll('.in-flight').length), 0);
      ok('one complete deal with no outstanding card flights');
    }
    ok(label + ': game started in the page, 52 card elements');
    if (nBots === 1) {
      await until(() => !window.__ms.ui().busy && !window.__ms.ui().intro && window.__ms.game().phase === 'swap', 'swaps available');
      const version = await ev(() => {
        const g = window.__ms.game(), p = g.players[0];
        const el = c => document.querySelector('.card[data-id="'+c.id+'"]');
        window.stableSlots = [...g.draw,...g.players[1].hand,...g.players[1].down].map(el);
        window.swapped = [p.up[0].id,p.hand[0].id];
        el(p.up[0]).click();
        el(p.hand[0]).click();
        return g.version;
      });
      await until(v => window.__ms.game().version > v, 'swap confirmed', version);
      assert.ok(await ev(() => {
        const g = window.__ms.game(), p = g.players[0];
        return p.hand.some(c=>c.id===window.swapped[0]) && p.up.some(c=>c.id===window.swapped[1]) &&
          [...g.draw,...g.players[1].hand,...g.players[1].down].every((c,i)=>
            window.stableSlots[i]===document.querySelector('.card[data-id="'+c.id+'"]'));
      }), 'face-up-first swap keeps every opponent and deck back in its slot');
    }
    if (nBots === 1) { assert.equal(await ev(() => window.__ms.game().rules.fourOfAKindBurns), false); ok(label + ': the game was dealt with the voted rules'); }
    // reactions: another player's shows over their seat, mine reaches the server, no free-text box
    await until(() => window.__ms.remote().chatAfter != null, 'chat baseline');
    const before = db.t.shed_chat.length;
    assert.equal((await handle(db, bots[0].uid, { op: 'react', code, text: '😂' })).status, 200);
    await until(() => [...document.querySelectorAll('#fx .bubble')].some(b => b.textContent === '😂' && !b.classList.contains('me')), 'bot reaction bubble');
    assert.match(await text('#reactionStatus'), /Bot1/);
    assert.ok(await ev(()=>{
      const b=document.querySelector('#fx .bubble:not(.me)').getBoundingClientRect();
      const t=document.querySelector('#fx').getBoundingClientRect();
      return b.top>=t.top && b.bottom<=t.bottom && b.left>=t.left && b.right<=t.right;
    }),'opponent reaction fits inside visible table');
    assert.equal(await ev(() => !!document.querySelector('#chatBadge, #chatlog, #chatBtn.unread')), false);
    await click('#chatBtn');
    assert.equal(await ev(() => document.querySelector('#chatTextRow').classList.contains('hidden')), true);
    await click('#chatPanel .e[data-e="👏"]');
    for (let i = 0; i < 200 && !db.t.shed_chat.some(c => c.user_id === 'ui' && c.body === '👏'); i++) await wait(20);
    assert.ok(db.t.shed_chat.some(c => c.user_id === 'ui' && c.body === '👏'), 'my reaction reached the server');
    assert.equal(db.t.shed_chat.length, before + 2);
    await wait(200);
    assert.equal(await ev(() => document.querySelectorAll('#fx .bubble.me').length), 1);
    ok(label + ': reactions relayed both ways (bot 😂 bubble beside receiving hand, my 👏 stored once), preset-only panel');
    await page.screenshot({ path: shots + '/online-start-' + nBots + '.png' });
    if (nBots === 1) {
      // Tap an opponent's name: block and report sheet (App Store 1.2). Report with block ticked reaches the server.
      assert.match(await ev(()=>getComputedStyle(document.querySelector('#lblP1'),'::after').content),/•••/);
      await page.tap('#lblP1 .nm');
      await until(() => !!document.querySelector('#psSend'), 'report sheet');
      assert.match(await text('.sheet h2'), /Bot1/);
      await wait(700);
      await page.screenshot({ path: shots + '/report-sheet.png' });
      assert.equal(await ev(() => document.querySelector('#psSend').disabled), true, 'report needs a reason');
      await click('#psWhy .chip[data-k="name"]');
      await click('#psSend');
      await until(() => /report sent/.test((document.querySelector('.sheet h2') || {}).textContent || ''), 'report sent');
      assert.ok(db.t.shed_reports.some(x => x.reporter === 'ui' && x.target === bots[0].uid && x.reason === 'name' && x.code === code));
      assert.ok(db.t.shed_blocks.some(x => x.blocker === 'ui' && x.blocked === bots[0].uid));
      await click('#psOk');
      await handle(db, 'ui', { op: 'unblock', user: bots[0].uid }); // the rest of the drive plays Bot1 again
      ok(label + ': hold a name, report it (block ticked): report and block stored, back to the game');
    }
    if (process.argv.includes('--sign-out')) {
      await ev(()=>{
        localStorage.setItem('ms.saved','1');
        localStorage.setItem('ms.backupOwner','ui');
        window.__MS_TRANSPORT.account=async()=>({anon:false,providers:['Google']});
      });
      await click('#bProf');
      await click('#saveCard #signOutHere');
      assert.equal(await text('#outLeave'),'Leave for now');
      await click('#outBack');
      assert.ok(await ev(()=>__ms.game().online));
      await click('#signOutHere');
      await click('#outLeave');
      await until(()=>!!document.querySelector('#outConfirm'),'sign-out confirmation after leaving online');
      assert.ok(await ev(()=>__ms.game().meta.lobby && localStorage.getItem('ms.saved')==='1'));
      await click('#outBack');
      await click('#pClose');
      await until(()=>!!document.querySelector('#hProfile'),'home after cancelling sign-out');
      ok('Sign out visible online, leave for now and cancel preserve the account');
      return;
    }
    // play it out
    let shot = false;
    let reloaded = false, moves = 0;
    for (let guard = 0; guard < 6000; guard++) {
      if (guard && guard % 500 === 0) {
        const state = await ev(() => {
          const g = window.__ms.game();
          return {version:g.version, phase:g.phase, turn:g.turn, busy:window.__ms.ui().busy,
            follow:g.follow?.pi, hand:g.players[0].hand.length, up:g.players[0].up.length, down:g.players[0].down.length};
        });
        console.log(label, {guard,moves,state,server:view('ui',code).version});
      }
      const phase = await ev(() => window.__ms.game().phase);
      if (phase === 'over') break;
      if (reloadAt && !reloaded && moves >= reloadAt) {
        reloaded = true;
        await page.reload();
        await until(() => window.__ms && window.__ms.game() && !window.__ms.ui().busy, 'reloaded');
        await click('#bNew');
        await until(() => !!document.querySelector('#mode'), 'setup sheet 2');
        await click('#mode button[data-m="online"]');
        await click('#rNew');
        await until(() => !!document.querySelector('.olRes'), 'your tables list');
        assert.match(await text('#olMine'), new RegExp(code));
        assert.match(await text('#olMine'), /Your turn|Their turn/);
        await click('.olRes');
        await until(() => window.__ms.game().online === true && window.__ms.game().phase !== 'swap', 'resumed in play');
        await until(() => !window.__ms.ui().intro && !window.__ms.ui().hideui, 'resume deal');
        assert.equal(await cardCount(), 52);
        ok(label + ': page reloaded mid game and resumed at the right place');
        if (motion) {
          assert.equal(await ev(() => window.__dealt), 0);
          ok('reconnected during play without a second deal');
          return;
        }
      }
      if (!shot && moves > 12 && await ev(() => !window.__ms.ui().busy && window.__ms.game().turn === 0)) { shot = true; await page.screenshot({ path: shots + '/online-mid-' + nBots + '.png' }); }
      const bm = await botsMove(bots, code);
      if (bm === 'wait') { await wait(10); continue; }
      if (bm) { moves++; await wait(5); continue; }
      const m = await uiMove();
      if (m) moves++;
      await wait(15);
      // the page and the server must agree about the table
      if (moves % 15 === 0) {
        const r = view('ui', code);
        await until(v => window.__ms.digest() === v || window.__ms.ui().busy, 'digest check', Online.digest(Online.fromView(r.view)));
      }
    }
    await until(() => window.__ms.game().phase === 'over', 'game over');
    if (!reloadAt) assert.equal(await ev(() => window.__ms.remote().playResyncs), 0);
    if (rematchTest) {
      await until(() => !!document.querySelector('#instantRematch') || !!document.querySelector('#again'), 'rematch action');
      await ev(() => (document.querySelector('#instantRematch') || document.querySelector('#again')).click());
      await until(() => /Waiting for your opponent/.test(document.querySelector('#olStatus')?.textContent), 'automatic rematch offered');
      const next = lobbyOf(db,code).next;
      assert.equal(lobbyOf(db,next).status,'lobby');
      assert.equal(starts,1);
      missingHand = true;
      const reply = await handle(db,bots[0].uid,{op:'rematch',code});
      assert.equal(reply.body.code,next);
      await until(id => window.__ms.game().matchCode === id && window.__ms.game().phase === 'swap' && !window.__ms.ui().intro, 'second deal',next);
      assert.equal(starts,2);
      assert.equal(missingHand,false);
      assert.deepEqual(lobbyOf(db,next).rules,lobbyOf(db,code).rules);
      assert.equal(await cardCount(),52);
      ok('Both opted in, one automatic start, unchanged rules and all 52 cards after a delayed hand');
      return;
    }
    await until(() => /Back to online/.test(document.querySelector('#modal').textContent) && /Rematch|Revenge match/.test((document.querySelector('#again') || {}).textContent || ''), 'over sheet');
    assert.equal(await cardCount(), 52);
    ok(label + ': played to the end in ' + moves + ' moves, over sheet offers Rematch and Back to online');
    if (nBots === 1) {
      const tally = await text('#modal .rival');
      assert.doesNotMatch(tally, /🪨|draw level|lead by/);
      assert.match(tally, /^Head-to-head winsMatt \d+ – \d+ Bot1/);
      const myUid = await ev(() => window.__MS_TRANSPORT.uid);
      const truth = (await handle(db, myUid, { op: 'h2h', with: [bots[0].uid] })).body.h2h[bots[0].uid];
      await until(t => new RegExp('^Head-to-head winsMatt ' + t.w + ' – ' + t.l + ' Bot1').test((document.querySelector('#modal .rival') || {}).textContent || ''), 'tally matches the server', truth);
      ok(label + ': game-over sheet shows the running tally: ' + tally.replace(/\s+/g, ' ') + ', the same as the server');
    }
    if (nBots === 1 && !label.includes('follow')) {
      // the other player asks first: my button says so, one tap seats me at the new table
      const r = await handle(db, bots[0].uid, { op: 'rematch', code });
      assert.equal(r.status, 200);
      await until(() => /wants a rematch/.test(document.querySelector('#rematchStatus').textContent), 'rematch offer');
      assert.match(await text('#rematchStatus'), /^Bot1 wants a rematch/);
      assert.equal(await text('#again'),'Join rematch');
      assert.equal(await text('#setup'),'No thanks');
      await click('#again');
      await until(() => document.querySelector('.feltWait #olStatus'), 'rematch on felt');
      await until(() => /Bot1/.test(document.querySelector('#olSeats').textContent) && /Matt/.test(document.querySelector('#olSeats').textContent), 'both at the rematch');
      ok(label + ': Bot1 asked for a rematch, my button said so, one tap seated me at table ' + r.body.code);
      await click('#olLeave');
      await until(() => !!document.querySelector('#olMake'), 'back to online sheet');
    } else {
      await click('#setup');
      await until(() => !!document.querySelector('#olMake'), 'back to online sheet');
    }
    await click('#olClose');
    if (nBots === 1 && !label.includes('follow')) {
      // a wrong count on the device is put right by the server when the profile opens
      const myUid = await ev(() => window.__MS_TRANSPORT.uid);
      const truth = (await handle(db, myUid, { op: 'h2h', with: [bots[0].uid] })).body.h2h[bots[0].uid];
      await handle(db, bots[0].uid, { op:'profile', name:'Matty boom-boom' });
      await ev(u => { window.__ms.prof().h2h['h:' + u].w = 77; }, bots[0].uid);
      await click('#bProf');
      await until(t => [...document.querySelectorAll('#pH2h .row b')].some(b => b.textContent === t.w + ' – ' + t.l), 'profile tally from the server', truth);
      assert.equal(await ev(u => window.__ms.prof().h2h['h:' + u].w, bots[0].uid), truth.w);
      assert.match(await text('#pH2h'), /Matty boom-boom/);
      ok(label + ': a tampered device count (77 wins) was replaced by the server\'s ' + truth.w + ' – ' + truth.l + ' in the profile');
      await click('#pClose');
    }
  }

  if (process.argv.includes('--sign-out')) {
    try {
      await scenario('Online account',1,{players:2});
      assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
    return;
  }
  if (process.argv.includes('--races')) {
    try {
      await scenario('Two-seat race',1,{players:2,oneTap:true});
      assert.deepEqual(errors,[]);
    } finally { await browser.close(); }
    return;
  }
  if (motion) {
    try {
      await scenario('Real-time 4 players', 3, { players:4 }, 8);
      assert.ok(steps.some(s => s.includes('without a second deal')));
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
    return;
  }
  await scenario('2 players', 1, { players: 2 });
  if (process.argv.includes('--rematch')) { await browser.close(); assert.deepEqual(errors,[]); return; }
  await scenario('4 players, house rules, reload', 3, { players: 4, transparentOn: true, skipOn: true }, 25);
  await scenario('2 players, face-down follow-up', 1, { players: 2, blindFollow: true });

  // a friend taps the invite link: whose table, how full, the rules, one tap to sit down
  {
    const host = 'host9';
    await handle(db, host, { op: 'profile', name: 'Tali' });
    const code = (await handle(db, host, { op: 'create', rules: {}, max: 4 })).body.code;
    await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])) + '?join=' + code);
    await until(() => /Tali invited you/.test((document.querySelector('#olInvTitle') || {}).textContent || ''), 'invite title');
    assert.match(await text('#olInvSub'), /1 of 4 seats taken/);
    assert.match(await text('#olInvRules'), /House rules/);
    const pn = await ev(() => window.__ms.prof().name), shown = await text('#olMeName');
    if (pn === 'Player 1' || pn === 'You') assert.match(shown, /^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/); else assert.equal(shown, pn);
    assert.equal(await ev(() => document.querySelector('#olSit').disabled), false);
    ok('invite link: "Tali invited you", 1 of 4 seats, house rules, ready to sit as ' + shown);
    await click('#olEdit');
    await ev(() => { const i = document.querySelector('#olName'); i.value = 'b1tch'; i.dispatchEvent(new Event('input')); });
    assert.equal(await ev(() => document.querySelector('#olSit').disabled), true);
    assert.equal(await text('#olNameNote'), 'Try another name');
    await click('#olRoll');
    const rolled = await text('#olMeName');
    assert.equal(await ev(() => document.querySelector('#olSit').disabled), false);
    ok('a rude name blocks Sit down with "Try another name"; 🎲 gives a clean one (' + rolled + ')');
    await ev(() => { const i = document.querySelector('#olName'); i.value = 'Matt'; i.dispatchEvent(new Event('input')); });
    await click('#olSit');
    await until(() => /Table [A-Z2-9]{5}/.test((document.querySelector('.sheet h2') || {}).textContent || ''), 'waiting room after invite');
    await until(() => /Matt/.test(document.querySelector('#olSeats').textContent) && /Tali/.test(document.querySelector('#olSeats').textContent), 'seated');
    assert.ok(db.t.shed_seats.some(x => x.code === code && x.user_id === 'ui'));
    ok('one tap on Sit down: seated at Tali\'s table');
    await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])) + '?join=ZZZZ9');
    await until(() => /closed/.test((document.querySelector('#olInvTitle') || {}).textContent || ''), 'closed table');
    assert.equal(await text('#olSit'), 'Play the computer');
    ok('a dead link says the table has closed and offers the computer');
  }

  // Online with a computer player: the host adds one in the waiting room, it plays its own moves through nudges
  {
    db.botGap = 30;
    await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
    await until(() => window.__ms && window.__ms.game() && !window.__ms.ui().busy, 'ready for computer table');
    await ev(() => document.querySelector('#modal').classList.add('hidden'));
    await click('#bNew');
    await until(() => !!document.querySelector('#mode'), 'setup sheet');
    await click('#mode button[data-m="online"]');
    await click('#rNew');
    await until(() => !!document.querySelector('#olMake'), 'online sheet');
    await click('#olMake');
    await until(() => !!document.querySelector('#olBot'), 'Add a computer player');
    await click('#olBot');
    await until(() => /computer/.test(document.querySelector('#olSeats').textContent) && !document.querySelector('#olStart').disabled, 'computer seated');
    await wait(300);
    await page.screenshot({ path: shots + '/online-computer-lobby.png' });
    const code = (await text('.sheet h2')).replace('Table ', '').trim();
    await click('#olStart');
    await until(() => window.__ms.game() && window.__ms.game().online && window.__ms.game().phase !== 'over' && !window.__ms.ui().intro, 'computer game running');
    let botMoves = 0, guard = 0, lastV = 0;
    while (guard++ < 4000) {
      const g = await ev(() => { const x = window.__ms.game(); return { phase: x.phase, v: x.version, turn: x.turn }; });
      if (g.phase === 'over') break;
      if (g.v !== lastV) { if (g.turn !== 0) botMoves++; lastV = g.v; }
      await uiMove();
      await wait(25);
    }
    if (await ev(() => window.__ms.game().phase) !== 'over') console.log('STUCK', guard, botMoves, JSON.stringify(await ev(() => { const r = window.__ms.remote(), g = window.__ms.game(); return { turn: g.turn, v: g.version, rawV: r.raw && r.raw.version, bots: r.raw && r.raw.view.bots, rawTurn: r.raw && r.raw.view.turn, me: r.raw && r.raw.view.me, busy: window.__ms.ui().busy, rbusy: r.busy, infl: r.inflight, nud: r.nudging, live: r.live, follow: r.raw && r.raw.view.follow }; })), JSON.stringify(db.t.shed_games.find(x => x.code === code).version));
    assert.equal(await ev(() => window.__ms.game().phase), 'over');
    assert.ok(botMoves > 3, 'computer moved ' + botMoves);
    assert.equal(db.t.shed_results.filter(r => r.code === code).length, 2);
    await until(()=>!!window.__ms.prof().h2h['cpu-online'], 'computer result counted as CPU');
    assert.equal(await ev(()=>!!window.__ms.prof().h2h['h:'+window.__ms.game().seats[1]]),false);
    ok('online with a computer player: added in the waiting room, it played its own moves (' + botMoves + ' seen), game finished and counted');
  }

  // Delete my data from the profile: the server account and everything on the phone go (App Store 5.1.1(v))
  {
    await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
    await until(() => !!document.querySelector('#bProf'), 'loaded for delete');
    await ev(() => { document.querySelector('#modal').classList.add('hidden'); document.querySelector('#bProf').click(); });
    await until(() => !!document.querySelector('#pDel'), 'delete link in profile');
    await click('#pDel');
    await until(() => !!document.querySelector('#dYes'), 'delete confirm');
    await wait(700);
    await page.screenshot({ path: shots + '/delete-confirm.png' });
    assert.ok(db.t.shed_profiles.some(p => p.id === 'ui'));
    await click('#dYes');
    await until(() => !!document.querySelector('#dDone'), 'deleted');
    assert.match(await text('#modal'), /Sign in with Apple.*Stop Using/);
    assert.ok(!db.t.shed_profiles.some(p => p.id === 'ui'), 'online profile deleted');
    assert.equal(await ev(() => Object.keys(localStorage).filter(k => k.indexOf('ms.') === 0).length), 0, 'phone storage cleared');
    ok('Delete my data: confirm sheet, server account gone, nothing left on the phone');
  }

  console.log(steps.length + ' online checks');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
