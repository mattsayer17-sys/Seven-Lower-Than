// Headless check: every card in a big hand on a small phone has a thumb-sized strip (at least 40 px wide and tall)
// where a tap lands on that card and no other. Launch review, 6 Dec: a 16-card hand at 375 wide showed 33 pt per card.
// Usage: node tools/bighand-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  for (const [w, h, n] of [[375, 667, 16], [375, 667, 24], [390, 844, 16], [320, 568, 14]]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
    await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
    const ev = (fn, ...a) => page.evaluate(fn, ...a);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const until = async (fn, label, k = 600) => { for (let i = 0; i < k; i++) { if (await ev(fn)) return; await wait(25); } throw new Error('timeout: ' + label); };
    await until(() => window.__ms && window.__ms.game(), 'game');
    await until(() => {
      const g = window.__ms.game(), ui = window.__ms.ui();
      if (ui.intro) return false;
      if (g.phase === 'swap' && !ui.busy) { const b = document.querySelector('#bReady'); if (b) b.click(); return false; }
      return g.phase === 'play' && g.turn === 0 && !ui.busy;
    }, 'your go');
    await ev(() => {
      document.querySelector('#bSet').click();
      const tap=()=>document.querySelector('#setTap');
      const before=tap().getAttribute('aria-checked');
      tap().click();
      if (tap().getAttribute('aria-checked')===before) throw Error('One-tap did not change');
      tap().click();
      const haptic=document.querySelector('#setHaptics');
      const initial=window.__ms.settings().haptic;
      haptic.click();
      if(window.__ms.settings().haptic===initial || haptic.getAttribute('aria-checked')!==String(!initial))
        throw Error('Haptics toggle out of sync');
      haptic.click();
      document.querySelector('#setX').click();
    });
    await ev(k => {
      const g = window.__ms.game(), me = g.players[0];
      const pool = g.draw.concat(...g.players.slice(1).map(p => p.hand));
      while (me.hand.length < k && pool.length) me.hand.push(pool.pop());
      me.hand.length = Math.min(me.hand.length, k);
      window.__ms.render();
    }, n);
    await wait(700);
    const res = await ev(() => {
      const me = window.__ms.game().players[0];
      return me.hand.map(c => {
        const el = document.querySelector('#cards .card[data-id="' + c.id + '"]');
        if (!el) return { id: c.id, w: 0, h: 0 };
        const r = el.getBoundingClientRect();
        // widest strip on any row, and how tall the band is where a row still has a 40 px strip
        let best = 0, tall = 0, band = 0;
        for (let y = r.top + 2; y < r.bottom - 2; y += 4) {
          let run = 0, rowBest = 0;
          for (let x = r.left + 1; x < r.right - 1; x += 2) {
            const hit = document.elementFromPoint(x, y);
            if (hit && hit.closest('.card') === el) { run += 2; rowBest = Math.max(rowBest, run); } else run = 0;
          }
          best = Math.max(best, rowBest);
          if (rowBest >= 40) { band += 4; tall = Math.max(tall, band); } else band = 0;
        }
        return { id: c.id, w: best, h: tall };
      });
    });
    const worst = res.reduce((a, b) => (Math.min(b.w, b.h) < Math.min(a.w, a.h) ? b : a));
    assert.ok(worst.w >= 40 && worst.h >= 40, w + 'x' + h + ' with ' + n + ' cards: smallest tap strip ' + worst.w + 'x' + worst.h + ' px');
    console.log('ok  ' + w + 'x' + h + ', ' + n + ' cards: smallest tap strip ' + worst.w + 'x' + worst.h + ' px');
    assert.deepEqual(errors, []);
    await page.close();
  }
  await browser.close();
})().catch(e => { console.error('FAIL ' + e.message); process.exit(1); });
