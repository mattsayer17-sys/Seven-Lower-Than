// A matching face-up card can accompany the last hand card.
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
  await page.goto(process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2]));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 600) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(25); } throw new Error('timeout: ' + label); };
  const tapCard = id => ev(i => document.querySelector('#cards .card[data-id="' + i + '"]').click(), id);

  await until(() => window.__ms && window.__ms.game(), 'game');
  await ev(() => window.__ms.setSettings({ oneTap: false }));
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
    g.openingRank = null; me.hand = [h]; me.up = [u]; g.draw = []; g.pile = [{ id: 900, rank: '6', suit: 'S' }];
    window.__ms.render();
    return { hand: h.id, up: u.id };
  });
  await wait(300);
  await tapCard(ids.hand);
  assert.deepEqual(await ev(() => window.__ms.ui().sel), [ids.hand,ids.up]);
  await tapCard(ids.up);
  assert.deepEqual(await ev(() => window.__ms.ui().sel), [ids.hand]);
  await tapCard(ids.up);
  await ev(() => document.querySelector('#bPlay').click());
  assert.equal(await ev(() => window.__ms.game().players[0].up.length),0);
  console.log('ok  last hand card and matching face-up card played together');
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
