// Headless check of the daily deal: the deal is the same every time today, the first go is counted (result, turns,
// cards picked up), a replay is practice and changes nothing, the share text has the daily number and the streak,
// and a missed day a week does not break the streak.
// Usage: node tools/daily-drive.js dist/index.html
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
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; window.__dailyLog = []; window.__fakeBoard = { players: 42, wins: 30, rank: 7, better: 83, hist: [{ b: 2, n: 4 }, { b: 3, n: 11 }, { b: 4, n: 9 }, { b: 6, n: 5 }, { b: 11, n: 1 }], top: [{ rank: 1, name: 'Brave Otter', res: 'win', turns: 31, left: 0 }, { rank: 2, name: 'Lucky Heron', res: 'win', turns: 38, left: 0 }, { rank: 7, name: 'You', res: 'win', turns: 52, left: 0, me: true }] }; if (!localStorage.getItem('drive-run')) { localStorage.clear(); localStorage.setItem('drive-run', '1'); } });
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 2400) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(50); } throw new Error('timeout: ' + label); };
  await until(() => window.__ms && document.querySelector('#bNew'), 'app');
  assert.equal(await ev(() => document.querySelector('#bDaily').classList.contains('due')), true, 'header dot before playing');
  const openSetup = async () => { await ev(() => { document.querySelector('#bNew').click(); }); await until(() => document.querySelector('#dPlay'), 'daily row'); };
  // play the daily with the computer moving for you too
  const playDaily = async () => {
    await openSetup();
    const row = await ev(() => document.querySelector('#dPlay').closest('.row').innerText);
    await ev(() => document.querySelector('#dPlay').click());
    await until(() => document.querySelector('#modal:not(.hidden) #dDeal, #modal:not(.hidden) #dPractise'), 'daily intro');
    const intro = await ev(() => document.querySelector('.sheet').innerText);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/daily-intro-' + (globalThis.__n = (globalThis.__n || 0) + 1) + '.png' });
    await ev(() => (document.querySelector('#dDeal') || document.querySelector('#dPractise')).click());
    await until(() => { const g = window.__ms.game(); return g && g.meta && g.meta.daily; }, 'daily game');
    const deal = await ev(() => window.__ms.game().players.map(p => p.hand.concat(p.up, p.down).map(c => c.rank + c.suit).join(',')).join('|'));
    if (await ev(() => window.__ms.game().meta.counted)) {
      const snapshot = () => ev(() => {
        const g = window.__ms.game();
        return JSON.stringify([g.phase,g.turn,g.players,g.draw,g.pile,g.burned,g.turns,g.meta.picked,g.rng.state(),g.follow]);
      });
      const resume = async reload => {
        const before = await snapshot();
        await ev(() => document.querySelector('#bHome').click());
        assert.match(await ev(() => document.querySelector('#hDaily').innerText), /Resume/);
        if (reload) await page.reload();
        await openSetup();
        await ev(() => document.querySelector('#dPlay').click());
        assert.match(await ev(() => document.querySelector('#dDeal').innerText), /Resume/);
        await ev(() => document.querySelector('#dDeal').click());
        assert.equal(await snapshot(), before, 'daily state changed on resume');
        assert.ok(await ev(() => window.__ms.game().meta.counted));
      };
      await until(() => !window.__ms.ui().busy, 'ready to swap');
      const original = await snapshot();
      await ev(() => {
        const p = window.__ms.game().players[0];
        for (const c of [p.hand[0], p.up[0]]) document.querySelector('.card[data-id="'+c.id+'"]').click();
      });
      assert.notEqual(await snapshot(), original);
      await resume(false);
      await ev(() => document.querySelector('#bReady').click());
      await until(() => {const g = window.__ms.game(); return g.phase === 'play' && !g.turn && !window.__ms.ui().busy;}, 'my move');
      await resume(true);
    }
    await ev(() => { const g = window.__ms.game(); g.players[0].human = false; if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); } });
    await until(() => { const g = window.__ms.game(); if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); } else if (g.turn === 0 && !window.__ms.ui().busy) window.__ms.advance(); return g.phase === 'over' && document.querySelector('#again'); }, 'game over');
    await wait(300);
    const over = await ev(() => document.querySelector('.sheet').innerText);
    await ev(() => document.querySelector('#again') && window.__ms.render());
    return { row, intro, deal, over, meta: await ev(() => window.__ms.game().meta) };
  };
  const a = await playDaily();
  assert.match(a.row, /Daily Deal\n/);
  assert.match(a.row, /TODAY'S DEAL/);
  assert.match(a.row, /Fewest turns wins/);
  assert.equal(a.meta.counted, true);
  const today = await ev(() => new Date().toISOString().slice(0, 10));
  const rec = await ev(d => window.__ms.prof().daily[d], today);
  assert.ok(rec && rec.res && rec.turns > 0 && rec.picked >= 0, 'first go recorded: ' + JSON.stringify(rec));
  assert.match(a.over, /Daily Deal [A-Za-z]{3} \d{1,2} [A-Za-z]{3}/i);
  assert.match(a.intro, /same cards/i); assert.match(a.intro, /Same rules for everyone/); assert.match(a.intro, /10\s+(?:\S+\s+)?burns the pile/); // the card's symbol sits between them
  assert.match(a.over, /Better than 83% of 42 players today/); assert.match(a.over, /Brave Otter/);
  const sent = await ev(() => window.__dailyLog);
  assert.equal(sent.length, 1, 'one board row for the counted go'); assert.equal(sent[0].day, today); assert.equal(sent[0].turns, rec.turns); assert.ok(sent[0].anon && sent[0].name);
  assert.equal(await ev(() => document.querySelector('#bDaily').classList.contains('due')), false, 'header dot clears once played');
  console.log('ok  intro, result with rank, histogram and top 10, one row sent to the board: ' + JSON.stringify(sent[0]));
  console.log('ok  first go counted: ' + JSON.stringify(rec));
  // a replay: same deal, practice, the record does not change
  await ev(() => { const x = document.querySelector('.sheet .btn#setup'); if (x) x.click(); });
  const totals = () => ev(()=>{const p=window.__ms.prof();return [p.g,p.w,p.m,p.h2h,p.ws];});
  const before = await totals();
  const b = await playDaily();
  assert.deepEqual(await totals(),before,'practice must not change overall wins or CPU stats');
  assert.match(b.row, /Done\. Next deal/);
  assert.match(b.intro, /Practise|practice/);
  assert.equal(await ev(() => window.__dailyLog.length), 1, 'practice sent a board row');
  assert.equal(b.deal, a.deal, 'the daily deal is the same cards every time today');
  assert.equal(b.meta.counted, false);
  assert.deepEqual(await ev(d => window.__ms.prof().daily[d], today), rec, 'a practice game changed the counted result');
  assert.match(b.over, /your go today/i);
  console.log('ok  replay is the same deal, practice only, record unchanged');
  // share text and streak with one missed day forgiven
  const share = await ev(() => {
    const p = window.__ms.prof(), day = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
    [1, 2, 4, 5].forEach(n => { p.daily[day(n)] = { res: 'win', turns: 20, picked: 3, left: 4 }; });
    return document.querySelector('#bNew') && (window.__share = null, null);
  });
  void share;
  const st = await ev(() => { const s = window.__ms.prof(); return s; });
  void st;
  const txt = await ev(() => new Promise(res => {
    navigator.share = o => { res(o.text); return Promise.resolve(); };
    document.querySelector('#bNew').click();
    const tap = (sel, n) => { const el = document.querySelector(sel); if (el) el.click(); else if (n > 0) setTimeout(() => tap(sel, n - 1), 100); };
    setTimeout(() => tap('#dPlay', 20), 300);
    setTimeout(() => tap('#dShare2', 40), 700);
  }));
  assert.match(txt, /^Shiphead Daily Deal [A-Za-z]{3} \d{1,2} [A-Za-z]{3} /);
  assert.match(txt, /5 day streak/, 'today, 1, 2, (3 missed, forgiven), 4, 5 = 5 days: ' + txt);
  assert.match(txt, /playshiphead\.com$/);
  console.log('ok  share text:\n' + txt.replace(/^/gm, '      '));
  assert.deepEqual(errors, []);
  console.log('page errors: 0');
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
