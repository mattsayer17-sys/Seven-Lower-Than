// Screenshots for review (11 Dec): the card symbols on a live table, the daily intro with no rules card under it,
// and the sideways table. Usage: node tools/symbols-shot.js dist/index.html /tmp/shots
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
  // a table with every symbol on show: deal a hand of 2, 3, 4, 7, 8 and 10 for me
  await page.evaluate(() => {
    const g = window.__ms.game(), me = g.players[0];
    const want = ['2', '3', '4', '7', '8', '10'];
    const pool = g.draw.concat(me.hand);
    me.hand = want.map(r => pool.find(c => c.rank === r) || { id: 900 + r.length, rank: r, suit: 'S', hidden: false }).filter(Boolean);
    document.querySelectorAll('#coach,#trules').forEach(e => e.remove());
  });
  await wait(400);
  await page.screenshot({ path: path.join(out, 'table-symbols.png') });
  // the daily intro, opened from the header: nothing editable under it
  await page.evaluate(() => { const b = document.querySelector('#bDaily'); if (b) b.click(); });
  await wait(500);
  await page.screenshot({ path: path.join(out, 'daily-intro.png') });
  await page.keyboard.press('Escape');
  // the sideways table: a phone held sideways (landscape), and the same table kept upright with the turn on
  await page.evaluate(() => document.documentElement.classList.add('land'));
  await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 2 });
  await wait(400);
  await page.screenshot({ path: path.join(out, 'table-landscape.png') });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await wait(400);
  await page.screenshot({ path: path.join(out, 'table-turned.png') });
  await browser.close();
  console.log('shots in ' + out);
})().catch(e => { console.error(e); process.exit(1); });
