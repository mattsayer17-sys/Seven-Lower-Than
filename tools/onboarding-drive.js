// Headless check of first-run onboarding. Usage: node tools/onboarding-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
let steps0 = [];
(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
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

  // 1. a new player sees one card: "New to Shiphead?", on the standard table, with no pop-up and no name field
  await page.goto(url);
  await until(() => !!document.querySelector('#coach.on'), 'first-open card', 400);
  const cu = await ev(() => { const c = document.querySelector('#coach'); return { text: c.textContent, role: c.getAttribute('role'), label: c.getAttribute('aria-label'), modal: !document.querySelector('#modal').classList.contains('hidden'), buttons: [...c.querySelectorAll('button')].map(b => b.textContent.trim()), x: c.querySelector('#wPlay').getAttribute('aria-label'), cards: document.querySelectorAll('#cards .card').length }; });
  assert.equal(cu.modal, false, 'nothing modal on first launch');
  assert.match(cu.text, /New to Shiphead\?/); assert.match(cu.text, /Get rid of all your cards/);
  assert.deepEqual(cu.buttons, ['×', 'Show me (30 s)']);
  assert.equal(cu.x, 'Dismiss'); assert.equal(cu.role, 'region'); assert.equal(cu.label, 'New to Shiphead');
  assert.equal(cu.cards, 52, 'a game is dealt behind the card');
  ok('first launch: one "New to Shiphead?" card on a dealt table, no pop-up, Show me (30 s) and Dismiss');

  // 2. Dismiss goes to the home choices, Daily Deal or Play
  await click('#wPlay');
  await until(() => !!document.querySelector('#hDaily') && !document.querySelector('#coach'), 'home after dismiss', 400);
  assert.equal(await modalOpen(), true, 'home opens after Dismiss');
  assert.match(await text('#hDaily'), /Daily Deal/); assert.match(await text('#hPlay'), /Play a game/);
  ok('Dismiss opens the home choices: Play today\'s Daily Deal or Play a game');

  // 3. it never comes back: a reload goes straight to home, with no card
  await page.goto(url);
  await wait(1500);
  assert.equal(await ev(() => !!document.querySelector('#coach')), false, 'no first-open card on a later visit');
  ok('after Dismiss, a later visit never shows the card again');

  // 4. Show me (30 s) starts the demo from the card
  await fresh();
  await until(() => !!document.querySelector('#coach.on'), 'first-open card again', 400);
  await click('#wShow');
  await until(() => !document.querySelector('#coach'), 'card closes for the demo', 400);
  ok('Show me (30 s) starts the demo and the card closes');

  assert.deepEqual(errors, []);
  console.log(steps.join('\n') + '\npage errors: 0');
  await browser.close();
  srv.close();
})().catch(e => { console.error(steps0.join('\n') + '\nONBOARDING DRIVE FAILED:', e.message); process.exit(1); });
