// Review screenshots for the pair rule (11 Dec): a rank lifted as a group, one kept back, and the Play button text.
// Usage: node tools/pairs-shot.js dist/index.html /tmp/shots
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
(async () => {
  const out = process.argv[3] || '/tmp/shots';
  fs.mkdirSync(out, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
  await page.goto('file://' + path.resolve(process.argv[2]));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 400; i++) { if (await page.evaluate(() => !!(window.__ms && window.__ms.game()))) break; await wait(50); }
  // my hand: four 9s and a 2, my turn, empty pile
  const ids = await page.evaluate(() => {
    const g = window.__ms.game(), me = g.players[0];
    document.querySelectorAll('#coach,#trules').forEach(e => e.remove());
    const pool = g.draw.concat(me.hand);
    const nines = ['S', 'H', 'D', 'C'].map(s => pool.find(c => c.rank === '9' && c.suit === s) || { id: 700 + s.charCodeAt(0), rank: '9', suit: s, hidden: false });
    me.hand = nines.concat([pool.find(c => c.rank === '2') || { id: 799, rank: '2', suit: 'S', hidden: false }]);
    g.pile = [];
    return nines.map(c => c.id);
  });
  await wait(1200);
  const hasCard = await page.evaluate(id => !!document.querySelector('.card[data-id="' + id + '"]'), ids[0]);
  if (!hasCard) { const st = await page.evaluate(() => { const g = window.__ms.game(); return [g.phase, g.turn, document.querySelectorAll('.card').length]; }); console.log('state', JSON.stringify(st)); }
  await page.evaluate(id => document.querySelector('.card[data-id="' + id + '"]').click(), ids[0]);
  await wait(300);
  await page.screenshot({ path: path.join(out, 'pairs-lifted-all-four.png') });
  await browser.close();
  console.log('shots in ' + out);
})().catch(e => { console.error(e); process.exit(1); });
