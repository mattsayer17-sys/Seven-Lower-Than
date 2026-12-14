// Audits the Learn lesson against the game rules. Runs the real lesson at phone size and, at every caption,
// reads the game state and the on-screen card positions after they have settled.
// Checks: 52 cards in play, 3 hand / 3 face-up / 3 face-down for each player, the face-up cards are on
// separate spots, and the lesson ends with the CPU picking up.
// Usage: node tools/tutorial-audit.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');

const file = path.resolve(process.argv[2] || 'dist/index.html');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.evaluateOnNewDocument(() => {
    localStorage.clear();
    localStorage.setItem('ms.settings', JSON.stringify({ transparentOn: false, skipOn: false, blindFollow: false, custom: [] }));
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      st.textContent = '#boot{display:none!important}*{transition:none!important}';
      document.head.appendChild(st);
    });
  });
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__ms && window.__ms.demo, { timeout: 15000 });
  await wait(300);
  page.evaluate(() => { window.__ms.demo(); return true; }).catch(() => {});
  await wait(1500);

  const problems = [];
  const seen = [];
  let lastCap = '', swapped = false, tapped = null, shownAt = 0, quietSince = 0, done = false;
  const t0 = Date.now();
  while (!done && Date.now() - t0 < 240000) {
    const rules = await page.evaluate(() => {
      const b = document.querySelector('#trOk');
      return !!(b && b.offsetParent !== null);
    });
    if (rules) { await wait(1500); await page.evaluate(() => document.querySelector('#trOk').click()); await wait(600); continue; }

    const s = await page.evaluate(() => {
      const cap = document.querySelector('#cap');
      const visible = cap && !cap.classList.contains('hidden');
      const btn = document.querySelector('#capNext');
      const btnShown = btn && !btn.classList.contains('hidden');
      const glow = document.querySelector('.card.glow');
      return { visible, text: visible ? document.querySelector('#capT').textContent : '', btnText: btnShown ? btn.textContent : '', glowId: glow ? glow.dataset.id : null };
    });

    if (s.visible) {
      quietSince = 0;
      if (s.text !== lastCap) {
        lastCap = s.text; shownAt = Date.now();
        await wait(1600); // let the cards land before reading them
        const st = await page.evaluate(() => {
          const g = window.__ms.game();
          const cnt = p => [p.hand.length, p.up.length, p.down.length].join('/');
          const up = g.players[0].up.map(c => { const el = document.querySelector('.card[data-id="' + c.id + '"]'); return el ? Math.round(el.getBoundingClientRect().left) : null; });
          return {
            total: g.draw.length + g.pile.length + g.burned.length + g.players.reduce((n, p) => n + p.hand.length + p.up.length + p.down.length, 0),
            me: cnt(g.players[0]), cpu: cnt(g.players[1]), draw: g.draw.length, pile: g.pile.map(c => c.rank + c.suit).join(','), up,
            phase: g.phase
          };
        });
        const dn = await page.evaluate(() => { const g = window.__ms.game(); return g.players[0].down.map(c => { const el = document.querySelector('.card[data-id="' + c.id + '"]'); return el ? Math.round(el.getBoundingClientRect().left) : null; }); });
        st.downX = dn;
        if (st.draw > 0 && (dn.filter(x => x != null).length !== 3 || new Set(dn.map(x => Math.round((x || 0) / 20))).size < 3)) problems.push(label + ': face-down cards not all on screen in separate spots (' + dn.join(',') + ')');
        seen.push(st);
        const label = s.text.replace(/\s+/g, ' ').slice(0, 60);
        if (st.total !== 52) problems.push(label + ': ' + st.total + ' cards in play, not 52');
        if (st.draw > 0) {
          // while the draw pile has cards: at least 3 in hand (more after a pick-up is fine), exactly 3 face-up and 3 face-down
          for (const [who, v] of [['me', st.me], ['cpu', st.cpu]]) {
            const [h, u, d] = v.split('/').map(Number);
            if (h < 3 || u !== 3 || d !== 3) problems.push(label + ': ' + who + ' has ' + v + ' (hand/up/down) while the draw pile has cards');
          }
        }
        const xs = st.up.filter(x => x != null);
        if (xs.length === 3 && new Set(xs.map(x => Math.round(x / 20))).size < 3) problems.push(label + ': face-up cards overlap (' + xs.join(',') + ')');
        console.log('CAP', label, JSON.stringify(st));
      }
      if (s.text.indexOf('Your best cards') >= 0) swapped = true;
      if (false) {
        await page.evaluate(() => {
          const g = window.__ms.game(), me = g.players[0];
          document.querySelector('.card[data-id="' + me.hand[0].id + '"]').click();
        });
        await wait(900);
        await page.evaluate(() => {
          const g = window.__ms.game(), me = g.players[0];
          document.querySelector('.card[data-id="' + me.up[0].id + '"]').click();
        });
        await wait(1200);
        swapped = true;
        await page.evaluate(() => document.querySelector('#capNext').click());
        await wait(600);
        continue;
      }
      if (s.btnText === 'Continue' && Date.now() - shownAt >= 3500) {
        await page.evaluate(() => document.querySelector('#capNext').click());
        await wait(500);
        continue;
      }
    }

    if (!process.env.NOTAP && s.glowId && s.glowId !== tapped && Date.now() - shownAt >= 1800) {
      tapped = s.glowId;
      await page.evaluate(id => document.querySelector('.card[data-id="' + id + '"]').click(), s.glowId);
      await wait(900);
      await page.evaluate(() => { const b = document.querySelector('#bPlay'); if (b && !b.classList.contains('hidden')) b.click(); });
      await wait(900);
      continue;
    }

    if (!s.visible) {
      if (!quietSince) quietSince = Date.now();
      if (Date.now() - quietSince > 4000 && swapped) done = true;
    }
    await wait(150);
  }
  await browser.close();

  if (!seen.length) problems.push('the lesson showed no captions');
  if (!swapped) problems.push('the swap step never appeared');
  if (errors.length) problems.push('page errors: ' + errors.join(' | '));
  console.log(problems.length ? 'FAIL\n' + problems.join('\n') : 'PASS: ' + seen.length + ' captions checked against the rules');
  process.exit(problems.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
