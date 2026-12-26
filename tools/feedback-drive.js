// Headless check of tester feedback and play counts: events for open, start, end and quit part-way; the after-game
// question appears from the 2nd game, once a day, and a tap plus optional text is sent; Profile > Send feedback works.
// Nothing is sent over the network from file:// (window.__fbLog records what would be sent).
// Usage: node tools/feedback-drive.js dist/index.html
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
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; window.__MS_STATS = true; window.__fbLog = []; localStorage.clear(); });
  await page.goto(process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2]));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 2400) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(50); } throw new Error('timeout: ' + label); };
  await until(() => window.__ms && window.__ms.game(), 'app');
  const finish = async () => {
    await ev(() => { window.__ms.game().players[0].human = false; });
    await until(() => { const g = window.__ms.game(); if (g.phase === 'over') return !!document.querySelector('#modal:not(.hidden) #again:not([data-busy])'); if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); } else if (g.turn === 0 && !window.__ms.ui().busy) window.__ms.advance(); return false; }, 'game over');
  };
  const again = async () => { await ev(() => { window.__old = window.__ms.game(); document.querySelector('#again').click(); }); await until(() => window.__ms.game() !== window.__old && window.__ms.game().phase !== 'over', 'next deal'); };
  const kinds = () => ev(() => window.__fbLog.filter(x => x[0] === 'shed_events').map(x => x[1].kind + (x[1].mode ? ':' + x[1].mode : '')));
  await finish();
  assert.equal(await ev(() => !!document.querySelector('#fbAsk')), false, 'no question after the first game');
  await again(); await finish();
  assert.equal(await ev(() => !!document.querySelector('#fbAsk')), true, 'question after the second game');
  await ev(() => document.querySelector('.fbface[data-r="4"]').click());
  await until(() => !document.querySelector('.fbmore').classList.contains('hidden'), 'text box opens');
  await ev(() => { document.querySelector('#fbText').value = 'The 7 rule confused me'; document.querySelector('#fbSend').click(); });
  await until(() => /Thanks/.test(document.querySelector('#fbAsk').innerText), 'thanks');
  const fb = await ev(() => window.__fbLog.filter(x => x[0] === 'shed_feedback').map(x => x[1]));
  assert.equal(fb.length, 1); assert.equal(fb[0].rating, 4); assert.equal(fb[0].body, 'The 7 rule confused me');
  console.log('ok  after-game question from game 2: one submission combines rating and optional comment');
  await again(); await finish();
  assert.equal(await ev(() => !!document.querySelector('#fbAsk')), false, 'asked twice in one day');
  // quit part-way: start a game, play a little, then deal again
  await again();
  await ev(() => document.querySelector('#bNew') && document.querySelector('#bNew').click());
  await wait(400);
  await ev(() => { const b = [...document.querySelectorAll('#modal button')].find(b => /^(Deal|Play|Start)/i.test(b.textContent.trim()) && b.id !== 'dPlay'); if (b) b.click(); });
  await wait(600);
  const events = await ev(() => window.__fbLog.filter(x => x[0] === 'shed_events').map(x => x[1]));
  assert.ok(events.every(e => e.data.channel === 'review' && e.data.release === 69));
  const deals = events.filter(e => e.kind === 'start').map(e => e.data.deal);
  assert.equal(new Set(deals).size, deals.length);
  assert.ok(events.filter(e => e.kind === 'end').every(e => e.data.deal && deals.includes(e.data.deal)));
  const k = await kinds();
  console.log('events:', k.join(' '));
  assert.ok(k.includes('open'), 'open counted');
  assert.ok(k.includes('quit:solo'), 'quit part-way counted');
  assert.ok(k.filter(x => x === 'end:solo').length >= 3, 'three solo ends');
  assert.ok(k.includes('feedback_prompt:solo'), 'prompt counted');
  assert.ok(k.filter(x => x.startsWith('start')).length >= 3, 'starts counted');
  console.log('ok  events: open, start, end, prompt' + (k.some(x => x.startsWith('quit')) ? ', quit part-way' : ''));
  // Profile > Send feedback
  await ev(() => { const m = document.querySelector('#modal'); if (m && !m.classList.contains('hidden')) { const c = document.querySelector('#modal .btn'); void c; } document.querySelector('#bProf').click(); });
  await until(() => document.querySelector('#fbOpen'), 'feedback button in Profile');
  await ev(() => document.querySelector('#fbOpen').click());
  await until(() => document.querySelector('#fbBody'), 'feedback form');
  await ev(() => { document.querySelector('#fbBody').value = 'Love the daily'; document.querySelector('#fbEmail').value = 'tester@example.com'; window.__fbTestFail = true; document.querySelector('#fbGo').click(); });
  await until(() => document.querySelector('#fbGo')?.textContent === 'Retry', 'retry');
  assert.equal(await ev(() => document.querySelector('#fbBody').value), 'Love the daily');
  await ev(() => { window.__fbTestFail = false; const b = document.querySelector('#fbGo'); b.click(); b.click(); });
  assert.equal(await ev(() => window.__fbLog.filter(x => x[0] === 'shed_feedback').length), 3);
  await until(() => document.querySelector('#fbDone'), 'thank you');
  const last = await ev(() => window.__fbLog.filter(x => x[0] === 'shed_feedback').pop()[1]);
  assert.equal(last.body, 'Love the daily'); assert.equal(last.email, 'tester@example.com'); assert.equal(last.source, 'button');
  console.log('ok  Profile > Send feedback sends the message and the optional email');
  assert.deepEqual(errors, []);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
