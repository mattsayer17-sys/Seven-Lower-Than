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

  // 1. a new player lands straight in a dealt game: no question, no pop-up, no name; one cue on the felt
  await page.goto(url);
  await until(() => window.__ms && !!document.querySelector('#coach.on'), 'getting-started cue', 400);
  const cu = await ev(() => { const c = document.querySelector('#coach'); return { text: c.textContent, role: c.getAttribute('role'), label: c.getAttribute('aria-label'), modal: !document.querySelector('#modal').classList.contains('hidden'), know: !!document.querySelector('#wKnow'), name: !!document.querySelector('#wName'), watch: document.querySelector('#wWatch').textContent, x: document.querySelector('#wPlay').getAttribute('aria-label'), r: window.__ms.game().rules.ranks, cards: document.querySelectorAll('#cards .card').length }; });
  assert.equal(cu.modal, false, 'nothing modal on first launch');
  assert.equal(cu.know, false, 'no played-before question before the first game');
  assert.equal(cu.name, false, 'no name field before playing');
  assert.match(cu.text, /Get rid of all your cards/); assert.match(cu.text, /Tap a glowing card, then Play/);
  assert.equal(cu.watch, 'Show me (30 s)'); assert.equal(cu.x, 'Close');
  assert.equal(cu.role, 'region'); assert.equal(cu.label, 'Getting started');
  assert.deepEqual(['2', '7', '8', '10'].map(k => cu.r[k].effect), ['reset', 'lower', 'skip', 'burn']);
  assert.equal(Object.keys(cu.r).filter(k => ['stinger', 'transparent'].includes(cu.r[k].effect)).length, 0, 'no stinger or invisible card for a new player');
  assert.equal(cu.cards, 52);
  const nm = await ev(() => window.__ms.prof().name);
  assert.match(nm, /^[A-Z][a-z]+ [A-Z][a-z]+ \d\d$/, 'a name was suggested quietly: ' + nm);
  ok('first launch: the dealt game is ready to play, one cue on the felt, no question, standard rules; name "' + nm + '" suggested quietly');

  // 1b. after the first game is counted, the played-before question appears once, on the felt
  await afterFirstGame();
  await until(() => !!document.querySelector('#wKnow'), 'played-before question', 400);
  const fk = await ev(() => ({ know: document.querySelector('#wKnow').textContent, learn: document.querySelector('#wLearn').textContent, modal: !document.querySelector('#modal').classList.contains('hidden'), r: window.__ms.game().rules.ranks }));
  assert.equal(fk.modal, false);
  assert.match(fk.know, /deal me in/i); assert.match(fk.learn, /Teach me/);
  assert.deepEqual(['2', '7', '8', '10'].map(k => fk.r[k].effect), ['reset', 'lower', 'skip', 'burn']);
  ok('after the first game: "Played Shiphead before?" with Deal me in or Teach me; the rules stay standard');
  await click('#wKnow');
  await until(() => !!document.querySelector('#wWatch'), 'house rules card');
  const w = await ev(() => { const c = document.querySelector('#coach'); return { modal: !document.querySelector('#modal').classList.contains('hidden'), role: c.getAttribute('role'), label: c.getAttribute('aria-label'), name: !!document.querySelector('#wName'), buttons: ['#wWatch', '#wRead'].map(x => document.querySelector(x).textContent), x: document.querySelector('#wPlay').getAttribute('aria-label'), cards: document.querySelectorAll('#cards .card').length }; });
  assert.equal(w.modal, false, 'nothing modal on first launch');
  assert.equal(w.role, 'region'); assert.equal(w.label, 'Getting started'); assert.equal(w.name, false, 'no name field before playing');
  assert.deepEqual(w.buttons, ['Show me (30 s)', 'How to play']); assert.equal(w.x, 'Just play');
  // the house rules are on the card: the usual extras as switches, a card picker where it applies
  const q = await ev(() => ({ rows: [...document.querySelectorAll('#coach .qrow b')].map(b => b.textContent), on: [...document.querySelectorAll('#coach .qs')].map(x => x.checked), fixed: document.querySelector('#coach .qfixed').textContent }));
  assert.deepEqual(q.rows, ['Lower than', 'Skip a go', 'Invisible card', 'Stinger', 'Four of a kind burns', 'Face-down follow-up']);
  assert.deepEqual(q.on, [true, true, false, false, true, true]);
  assert.match(q.fixed, /2 resets, 10 burns, ace high/);
  // standard out of the box: move Skip a go to 9, then switch the stinger on; it stays off the 9
  await ev(() => { const s = document.querySelector('.qr[data-i="1"]'); s.value = '9'; s.dispatchEvent(new Event('change')); });
  await ev(() => { const s = document.querySelector('.qs[data-i="3"]'); s.checked = true; s.dispatchEvent(new Event('change')); });
  const r = await ev(() => { const k = window.__ms.game().rules.ranks; return { nine: k['9'].effect, st: Object.keys(k).filter(x => k[x].effect === 'stinger') }; });
  assert.equal(r.nine, 'skip'); assert.equal(r.st.length, 1); assert.notEqual(r.st[0], '9');
  ok('the card lists the house rules as switches, standard on; moving Skip a go to 9 changes the dealt game, and the stinger avoids the 9');
  assert.equal(w.cards, 52);
  // 2. Rules opens the written version
  await click('#wRead');
  await until(() => !!document.querySelector('.primer'), 'primer');
  assert.equal(await ev(() => document.querySelectorAll('.primer > li').length), 6);
  const spec = await text('.primer ul');
  assert.match(spec, /2: /); assert.match(spec, /10: /); assert.match(spec, /7: /); assert.match(spec, /Four of a kind/);
  assert.equal(await ev(() => !!document.querySelector('#coach')), false);
  ok('Rules: written walkthrough lists this table\'s special cards, the card goes away');
  await click('#pmDone');
  // the sheet closes on the next frame; under load that can be a beat after the click returns
  await until(() => document.querySelector('#modal').classList.contains('hidden'), 'walkthrough closed');

  // 3. once only: a first launch cue that is dismissed does not come back after a reload
  await fresh();
  await until(() => window.__ms && !!document.querySelector('#coach.on'), 'cue for once-only', 400);
  await click('#wPlay');
  await until(() => !document.querySelector('#coach'), 'cue closed');
  await page.goto(url);
  await until(() => window.__ms && !window.__ms.ui().busy, 'ready again');
  await wait(2500);
  assert.equal(await modalOpen(), false);
  assert.equal(await ev(() => !!document.querySelector('#coach')), false);
  ok('after a reload the card does not come back');

  // 4. someone who has already played is not welcomed
  await ev(() => { const P = JSON.parse(localStorage.getItem('ms.profiles')); P.list[0].flags = {}; P.list[0].g = 3; localStorage.setItem('ms.profiles', JSON.stringify(P)); });
  await page.goto(url);
  await until(() => window.__ms && !window.__ms.ui().busy, 'ready played');
  await wait(2500);
  assert.equal(await ev(() => !!document.querySelector('#coach')), false);
  ok('an existing player (games played) skips it');

  // 5. Setup has the read button too
  await click('#bNew');
  await until(() => !!document.querySelector('#primerBtn'), 'setup');
  await click('#primerBtn');
  await until(() => !!document.querySelector('.primer'), 'primer from setup');
  assert.equal(await text('#sheetTitle'), 'How it works');
  await page.keyboard.press('Escape');
  await wait(50);
  assert.equal(await modalOpen(), false);
  ok('Setup: "Read" opens the same text, Escape closes it');

  // 6. Watch starts the walkthrough, and Skip ends it
  await fresh();
  await until(() => window.__ms && !!document.querySelector('#wWatch'), 'cue watch', 400);
  await click('#wWatch');
  await until(() => !document.querySelector('#cap').classList.contains('hidden'), 'tour caption', 400);
  ok('Watch starts the walkthrough (caption on screen)');
  await click('#capSkip');
  await until(() => document.querySelector('#cap').classList.contains('hidden') && !window.__ms.tour(), 'tour skipped', 600);
  ok('Skip ends it');

  // 6b. Teach me: straight onto the felt (no Setup screens), standard rules, and they stay standard afterwards
  await fresh();
  await afterFirstGame();
  await until(() => window.__ms && !!document.querySelector('#wLearn'), 'welcome learn', 400);
  await click('#wLearn');
  await until(() => !document.querySelector('#cap').classList.contains('hidden'), 'beginner caption', 400);
  await until(() => !!window.__ms.tour(), 'beginner tour on the felt', 600);
  assert.equal(await modalOpen(), false, 'no Setup sheet in the beginner walkthrough');
  await click('#capSkip');
  await until(() => document.querySelector('#cap').classList.contains('hidden') && !window.__ms.tour(), 'beginner skipped', 600);
  const bs = await ev(() => { const s = window.__ms.settings(); return [s.skipOn, s.skipRank, s.transparentOn, s.custom.filter(r => r.on !== false).length, document.querySelector('#modal').classList.contains('hidden')]; });
  assert.deepEqual(bs, [true, '8', false, 0, true]);
  ok('Teach me runs the walkthrough on the felt only; afterwards the rules are standard and no Setup sheet opens');

  // 7. Just play dismisses it and remembers
  await fresh();
  await until(() => window.__ms && !!document.querySelector('#wPlay'), 'welcome 3', 400);
  await click('#wPlay');
  await until(() => !document.querySelector('#coach'), 'card closed');
  assert.equal(await ev(() => window.__ms.prof().flags.welcomed), true);
  ok('× closes it and remembers');

  // 7b. or just play a card: your first move puts it away
  await fresh();
  await until(() => window.__ms && !!document.querySelector('#coach.on'), 'welcome 3b', 400);
  await until(() => { const g = window.__ms.game(), ui = window.__ms.ui(); return g.phase === 'swap' && !ui.busy && !ui.intro; }, 'swap ready', 400);
  await click('#bReady');
  await until(() => { const g = window.__ms.game(), ui = window.__ms.ui(); return g.phase === 'play' && (g.turn !== 0 || !ui.busy); }, 'play', 600);
  for (let i = 0; i < 300 && await ev(() => !!document.querySelector('#coach')); i++) {
    await ev(() => { const g = window.__ms.game(), ui = window.__ms.ui(); if (g.turn !== 0 || ui.busy || ui.intro) return; const gr = window.Shed.legalGroups(g, 0); if (!gr.length) return document.querySelector('#bPick').click(); gr[0].forEach(c => document.querySelector('#cards .card[data-id="' + c.id + '"]').click()); const b = document.querySelector('#bPlay'); if (b && !b.disabled) b.click(); });
    await wait(30);
  }
  assert.equal(await ev(() => !!document.querySelector('#coach')), false);
  ok('playing your first card puts it away, no tap on the card needed');

  // 8. Escape also dismisses and the sheet is not shown again
  await fresh();
  await until(() => window.__ms && !!document.querySelector('#wPlay'), 'welcome 4', 400);
  await page.keyboard.press('Escape');
  await until(() => !document.querySelector('#coach'), 'escape closed');
  assert.equal(await ev(() => window.__ms.prof().flags.welcomed), true);
  ok('Escape dismisses it too');

  // 9. Lower than picks its own card; the footer button opens the full Rules tab
  await fresh();
  await afterFirstGame();
  await until(() => window.__ms && !!document.querySelector('#wKnow'), 'welcome 5 fork', 400);
  await click('#wKnow');
  await until(() => !!document.querySelector('#coach .qr[data-i="0"]'), 'welcome 5', 400);
  await ev(() => { const s = document.querySelector('.qr[data-i="0"]'); s.value = '6'; s.dispatchEvent(new Event('change')); });
  const lo = await ev(() => { const k = window.__ms.game().rules.ranks; return [k['6'].effect, k['7'].effect, window.__ms.settings().lowerRank]; });
  assert.deepEqual(lo, ['lower', null, '6']);
  await click('#wOwn');
  await until(() => !!document.querySelector('#pRules') && !document.querySelector('#pRules').hidden, 'rules tab from welcome');
  assert.equal(await ev(() => document.querySelector('#rSevRank').value), '6');
  ok('Lower than moves to 6 from the welcome card, and "Your own rules" opens the Rules tab with 6 picked');

  assert.deepEqual(errors, []);
  console.log(steps.join('\n') + '\npage errors: 0');
  await browser.close();
  srv.close();
})().catch(e => { console.error(steps0.join('\n') + '\nONBOARDING DRIVE FAILED:', e.message); process.exit(1); });
