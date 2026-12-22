// Matching cards toggle individually.
// Usage: node tools/pair-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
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
    g.openingRank = null; // This fixture replaces the opening deal with a mid-game turn.
    g.pile = []; window.__ms.ui().sel = []; window.__ms.render();
    return nines.map(c => c.id);
  });
  let [a, b] = await deal();
  const tap = id => ev(i => document.querySelector('.card[data-id="'+i+'"]').click(),id);
  const selected = () => ev(() => window.__ms.ui().sel);
  const msg = () => ev(() => document.querySelector('#msg').textContent);
  await tap(b);
  assert.deepEqual(await selected(),[b]);
  assert.match(await msg(),/matching cards/);
  await tap(a);
  assert.match(await msg(),/Tap the pile/);
  await tap(a);
  assert.deepEqual(await selected(),[b]);
  await tap(b);
  assert.deepEqual(await selected(),[]);
  assert.equal(await ev(() => window.__ms.game().pile.length),0);
  await tap(b);
  // Read the result in the same browser task as Play. FAST can run a CPU
  // reply before a second DevTools request, including a pickup or burn.
  const play = () => ev(() => {
    document.querySelector('#bPlay').click();
    const g = window.__ms.game();
    return { pile:g.pile.map(c => c.id), hand:g.players[0].hand.map(c => c.id) };
  });
  const single = await play();
  assert.deepEqual(single.pile, [b], 'only the lifted 9 was played');
  assert.ok(single.hand.includes(a), 'the kept 9 stays in hand');
  console.log('ok  keep one back: tap a lifted card to keep it, Play sends the rest');
  await until(() => { const g = window.__ms.game(); return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy; }, 'my go again');
  // a pair lifted and played whole
  [a, b] = await deal();
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), a);
  await tap(b);
  assert.doesNotMatch(await msg(),/Tap the pile/);
  assert.deepEqual((await ev(() => window.__ms.ui().sel)).sort(), [a, b].sort(), 'two taps lift both');
  assert.match(await ev(() => document.querySelector('#bPlay').textContent), /Play 2 9s/);
  assert.deepEqual((await play()).pile.sort(), [a,b].sort(), 'both 9s played');
  console.log('ok  pair lifted and played as Play 2 9s');
  await until(() => { const g = window.__ms.game(); return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy; }, 'my go again');
  [a, b] = await deal();
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  await tap(a);
  assert.match(await ev(() => document.querySelector('#bPlay').textContent), /Play 2 9s/);
  assert.ok(await ev(() => document.querySelector('#bAll').classList.contains('hidden')), 'no separate Play all button');
  console.log('ok  one Play button sends whatever is lifted');
  const queens = await ev(() => {
    const me = window.__ms.game().players[0];
    window.__ms.ui().sel = [];
    window.__ms.setSettings({oneTap:true});
    me.hand.slice(0,3).forEach(c=>{ c.rank='Q'; });
    window.__ms.render();
    return me.hand.slice(0,3).map(c=>c.id);
  });
  for (const n of [1,2,3,2,1]) {
    await tap(queens[Math.max(n,(await selected()).length)-1]);
    assert.deepEqual(await selected(),queens.slice(0,n));
    assert.equal(await ev(()=>document.querySelector('#bPlay').textContent),'Play '+n+' Queen'+(n===1?'':'s'));
  }
  assert.deepEqual(await ev(()=>{
    document.querySelector('#ring').click();
    return window.__ms.game().pile.map(c=>c.id);
  }),[queens[0]]);
  console.log('ok  three Queens, one-tap enabled, pile plays only one');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
