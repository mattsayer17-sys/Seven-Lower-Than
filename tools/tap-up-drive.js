// Headless check of the gameplay-first law: a tap on your own card while your last move is still playing out is never
// dropped when the go is yours again. Plays a 10 (burn, go again), then taps the next card 150 ms later.
// Usage: node tools/tap-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { localStorage.clear(); });
  await page.goto('file://' + path.resolve(process.argv[2]));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 600) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(25); } throw new Error('timeout: ' + label); };
  const tapCard = id => ev(i => document.querySelector('#cards .card[data-id="' + i + '"]').click(), id);

  await until(() => window.__ms && window.__ms.game(), 'game');
  await ev(() => window.__ms.setSettings({ oneTap: true }));
  // get through the swap and any opening CPU moves to your own go
  await until(() => {
    const g = window.__ms.game(), ui = window.__ms.ui();
    if (ui.intro) return false;
    if (g.phase === 'swap' && !ui.busy) { const b = document.querySelector('#bReady'); if (b) b.click(); return false; }
    return g.phase === 'play' && g.turn === 0 && !ui.busy;
  }, 'your go');

  // rig: draw pile finished, a 9 in hand and a 9 face-up, a 6 on the pile
  const ids = await ev(() => {
    const g = window.__ms.game(), me = g.players[0];
    const h = me.hand[0], u = me.up[0];
    h.rank = '9'; u.rank = '9';
    me.hand = [h]; me.up = [u]; g.draw = []; g.pile = [{ id: 900, rank: '6', suit: 'S' }];
    window.__ms.render();
    return { hand: h.id, up: u.id };
  });
  await wait(300);
  const pre = await ev(() => { const g = window.__ms.game(), u = window.__ms.ui(); return { pile: g.pile.map(c => c.rank), hand: g.players[0].hand.map(c => c.rank + ':' + c.id), up: g.players[0].up.map(c => c.rank + ':' + c.id), sel: u.sel, busy: u.busy, turn: g.turn, phase: g.phase, draw: g.draw.length, settle: u.settleUntil }; });
  console.log('PRE ' + JSON.stringify(pre));
  await tapCard(ids.hand);
  await wait(60);
  const mid = await ev(() => { const g = window.__ms.game(), u = window.__ms.ui(); return { pile: g.pile.map(c => c.rank), hand: g.players[0].hand.map(c => c.rank + ':' + c.id), up: g.players[0].up.map(c => c.rank + ':' + c.id), sel: u.sel, busy: u.busy, queued: u.queued }; });
  console.log('MID ' + JSON.stringify(mid));
  // the pair (hand 9 and face-up 9) is lifted; Play sends both, the same rule as always
  assert.deepEqual(mid.sel.slice().sort(), [ids.hand, ids.up].sort(), 'tapping one 9 lifts the pair');
  await ev(() => document.querySelector('#bPlay').click());
  await wait(150);
  const t0 = Date.now();
  await wait(50);
  // the tap may wait for the burn to finish (queued, not lost), so give it up to 3 s to be played
  const where = f => ev(f => { const g = window.__ms.game(); return { inHand: g.players[0].hand.concat(g.players[0].up).some(c => c.id === f), onPile: g.pile.some(c => c.id === f) }; }, f);
  let res = await where(ids.up);
  for (let i = 0; i < 150 && res.inHand; i++) { await wait(20); res = await where(ids.up); }
  if (res.inHand) {
    const st = await ev(() => { const g = window.__ms.game(), u = window.__ms.ui(); return { phase: g.phase, turn: g.turn, pile: g.pile.map(c => c.rank), hand: g.players[0].hand.map(c => c.rank + ':' + c.id), busy: u.busy, intro: u.intro, queued: u.queued, tour: !!window.__ms.ui().tour }; });
    console.log('STATE ' + JSON.stringify(st));
  }
  assert.equal(res.inHand, false, 'the face-up 5 tapped 150 ms after the hand 5 was dropped (still in hand after 3 s)');
  assert.equal(res.onPile, true);
  console.log('ok  burn then a second card 150 ms later: played (' + (Date.now() - t0) + ' ms after the tap)');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
