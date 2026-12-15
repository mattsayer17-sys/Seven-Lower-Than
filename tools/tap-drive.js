// Headless check of the gameplay-first law: a tap on your own card while your last move is still playing out is never
// dropped when the go is yours again. Plays a 10 (burn, go again), then taps the next card 150 ms later.
// Usage: node tools/tap-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { localStorage.clear(); });
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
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

  // rig the table: a 6 on the pile, you hold a 10 and a 5
  const ids = await ev(() => {
    const g = window.__ms.game(), me = g.players[0];
    const all = me.hand.concat(me.up);
    const ten = all[0], five = all[1], six = all[2];
    ten.rank = '10'; five.rank = '5'; six.rank = '6';
    me.hand = [ten, five];
    me.up = me.up.filter(c => c !== ten && c !== five && c !== six);
    g.openingRank = null; // This fixture replaces the opening deal with a mid-game turn.
    g.pile = [six];
    // no twin of the 5 in your table or in the draw pile: a second 5 would make a pair (lifted, not played) under one-tap
    me.up.forEach(c => { if (c.rank === '5') c.rank = '9'; });
    g.draw.forEach(c => { c.rank = '9'; });
    window.__ms.render();
    return { ten: ten.id, five: five.id };
  });
  await wait(300);
  await tapCard(ids.ten);
  await wait(150);
  const t0 = Date.now();
  await tapCard(ids.five);
  // the tap may wait for the burn to finish (queued, not lost), so give it up to 3 s to be played
  const where = f => ev(f => { const g = window.__ms.game(); return { inHand: g.players[0].hand.some(c => c.id === f), onPile: g.pile.some(c => c.id === f) }; }, f);
  let res = await where(ids.five);
  for (let i = 0; i < 150 && res.inHand; i++) { await wait(20); res = await where(ids.five); }
  if (res.inHand) {
    const st = await ev(() => { const g = window.__ms.game(), u = window.__ms.ui(); return { phase: g.phase, turn: g.turn, pile: g.pile.map(c => c.rank), hand: g.players[0].hand.map(c => c.rank + ':' + c.id), busy: u.busy, intro: u.intro, queued: u.queued, tour: !!window.__ms.ui().tour }; });
    console.log('STATE ' + JSON.stringify(st));
  }
  assert.equal(res.inHand, false, 'the 5 tapped 150 ms after the burn was dropped (still in hand after 3 s)');
  assert.equal(res.onPile, true);
  console.log('ok  burn then a second card 150 ms later: played (' + (Date.now() - t0) + ' ms after the tap)');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
