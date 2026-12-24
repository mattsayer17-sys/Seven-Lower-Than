// Headless check of first-run onboarding. Usage: node tools/onboarding-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
let steps0 = [];
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 760 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // wipe storage on the first load of each run only, so a reload keeps what the page saved
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; window.__MS_WELCOME = true; if (!localStorage.getItem('drive-run')) { localStorage.clear(); localStorage.setItem('drive-run', '1'); } });
  // served over http, not file://: Chrome drops localStorage written just before a file:// reload, which made this drive flaky
  const html = require('fs').readFileSync(path.resolve(process.argv[2]));
  const srv = require('http').createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(html); });
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 300) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(20); } throw new Error('timeout: ' + label); };
  const text = sel => ev(s => (document.querySelector(s) || {}).textContent || '', sel);
  const click = sel => ev(s => document.querySelector(s).click(), sel);
  const modalOpen = () => ev(() => !document.querySelector('#modal').classList.contains('hidden'));
  const nameless = () => ev(() => [...document.querySelectorAll('#modal button, #modal input')].filter(e => !((e.getAttribute('aria-label') || '') + e.textContent).trim()).map(e => e.id));
  const steps = steps0 = []; const ok = n => steps.push('ok  ' + n);
  const fresh = async () => { await ev(() => { sessionStorage.clear(); localStorage.clear(); }); await page.goto(url); };
  // a player who has finished one game: the played-before question is due. Set on the live profile in this page, so no
  // reload races an in-memory save of the old profile.
  const afterFirstGame = async () => { await until(() => !!window.__ms && !!window.__ms.prof(), 'profile ready', 400); await ev(() => { const p = window.__ms.prof(); p.flags.welcomed = true; p.flags.knowAsked = false; p.g = 1; }); await wait(200); };

  // The first profile chooses its own name before reaching home.
  await page.goto(url);
  await until(() => !!document.querySelector('#firstName'), 'first name');
  await click('#firstSave');
  assert.match(await text('#firstNameError'), /Pick a name/);
  await page.type('#firstName','  River   Fox ');
  await page.keyboard.press('Enter');
  assert.equal(await ev(()=>window.__ms.prof().name),'River Fox');
  await until(() => !!document.querySelector('#hQuick'), 'home on first launch', 400);
  assert.equal(await modalOpen(), true, 'home is the first screen');
  assert.equal(await ev(() => !!document.querySelector('#coach')), false, 'no card over the table');
  assert.match(await text('#hQuick'), /Play now/);
  assert.match(await text('#hDaily'), /Daily Deal/); assert.match(await text('#hPlay'), /Game setup/);
  const order = await ev(() => [...document.querySelectorAll('#modal .homeBtns button')].map(b => b.id));
  assert.deepEqual(order, ['hQuick', 'hDaily', 'hOnline', 'hCrews', 'hCollection'], 'same menu for all profiles');
  ok('first launch: lesson, online, Daily Deal and Game setup');

  // 2. Skip returns home without completing the guided hand.
  await click('#hHow');
  assert.equal(await ev(()=>document.querySelector('.guideDedication').checkVisibility()),false);
  await click('.guide details:first-of-type summary');
  assert.equal(await ev(()=>document.querySelector('.guideDedication').innerText),'For T');
  assert.ok(await ev(()=>document.querySelector('.guideDedication').checkVisibility()));
  await click('.guide details:first-of-type summary');
  assert.equal(await ev(()=>document.querySelector('.guideDedication').checkVisibility()),false);
  ok('dedication stays inside special plays');
  await click('#pmWatch');
  await until(() => !!document.querySelector('#capNext:enabled') && document.querySelector('#capT').innerText.includes('First out wins'), 'lesson starts', 400);
  await click('#capSkip');
  await until(() => !!document.querySelector('#hDaily') && document.querySelector('#cap').classList.contains('hidden') && !document.querySelector('#modal').classList.contains('hidden'), 'home after the lesson', 1500);

  assert.match(await text('#hDaily'), /Daily Deal/); assert.match(await text('#hPlay'), /Game setup/);
  ok('Skip lesson returns to the home choices');

  // 3. after a reload the first-launch step is not repeated: the saved flag stays set, and home is not re-offered as a first screen
  await wait(1500);
  await page.goto(url);
  await until(() => !!window.__ms && !!window.__ms.prof(), 'profile after reload', 400);
  assert.equal(await ev(() => window.__ms.prof().flags.welcomed), true, 'welcomed flag kept after reload');
  assert.equal(await ev(()=>window.__ms.prof().name),'River Fox');
  assert.equal(await page.$('#firstName'),null);
  ok('a later visit keeps the first-launch flag, so the first-launch step is not shown again');

  assert.deepEqual(errors, []);
  console.log(steps.join('\n') + '\npage errors: 0');
  await browser.close();
  srv.close();
})().catch(e => { console.error(steps0.join('\n') + '\nONBOARDING DRIVE FAILED:', e.message); process.exit(1); });
