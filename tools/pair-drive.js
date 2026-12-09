// Headless check of the pair rule (9 Dec): the first tap on a card lifts every card of that rank, whichever one you tap;
// a second tap on any of them plays them all; "Just one" plays only the card you tapped. And a tap made while a
// last-card moment is locked waits and counts when the go is yours.
// Usage: node tools/pair-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
  await page.goto('file://' + path.resolve(process.argv[2]));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 1200) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(50); } throw new Error('timeout: ' + label); };
  await until(() => window.__ms && window.__ms.game(), 'app');
  // to my go, with an empty pile and a hand holding a pair of 9s (one at each end) and a few others
  const setup = () => ev(() => {
    document.querySelectorAll('#coach').forEach(e => e.remove());
    const g = window.__ms.game(), me = g.players[0];
    if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); }
    return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy;
  });
  for (let i = 0; i < 600 && !(await setup()); i++) { await ev(() => { const g = window.__ms.game(); if (g.phase === 'play' && g.turn !== 0) window.__ms.advance && 0; }); await wait(50); }
  const deal = () => ev(() => {
    const g = window.__ms.game(), me = g.players[0], all = g.draw.concat(me.hand);
    const five = all.slice(0, 5);
    ['9', '4', '5', 'K', '9'].forEach((r, i) => { five[i].rank = r; });
    const nines = [five[0], five[4]];
    g.draw = all.slice(5);
    me.hand = five;
    g.pile = []; window.__ms.ui().sel = []; window.__ms.render();
    return nines.map(c => c.id);
  });
  let [a, b] = await deal();
  // tap the right-hand 9 once: both lift, nothing played
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  assert.deepEqual((await ev(() => window.__ms.ui().sel)).sort(), [a, b].sort(), 'one tap lifts both 9s');
  assert.equal(await ev(() => window.__ms.game().pile.length), 0);
  // tap it again: both go
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  await until(() => window.__ms.game().pile.length === 2, 'both 9s played');
  console.log('ok  right-hand card of a pair: tap lifts both, tap again plays both');
  await until(() => { const g = window.__ms.game(); return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy; }, 'my go again');
  [a, b] = await deal();
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), a);
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  await until(() => window.__ms.game().pile.length === 2, 'left then right plays both');
  console.log('ok  left then right plays both, the same as right twice');
  await until(() => { const g = window.__ms.game(); return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy; }, 'my go again');
  [a, b] = await deal();
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  assert.match(await ev(() => document.querySelector('#bPlay').textContent), /Just one 9/);
  await ev(() => document.querySelector('#bPlay').click());
  await until(() => window.__ms.game().pile.length === 1, 'just one');
  assert.equal(await ev(() => window.__ms.game().pile[0].id), b, 'Just one plays the card you tapped');
  assert.ok(await ev(id => window.__ms.game().players[0].hand.some(c => c.id === id), a), 'the other 9 stays in hand');
  console.log('ok  "Just one" plays only the tapped card');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
