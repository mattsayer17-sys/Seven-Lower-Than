// Records the lesson as a video: runs the real Learn lesson in headless Chrome at phone size,
// takes a frame every ~120 ms, then encodes an MP4 with ffmpeg.
// The pace follows the reading time of each caption, so nothing moves on until it has been read.
// Usage: node tools/tutorial-video.js dist/index.html out/tutorial.mp4
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const file = path.resolve(process.argv[2] || 'dist/index.html');
const out = path.resolve(process.argv[3] || 'out/tutorial.mp4');
const frames = path.join(require('os').tmpdir(), 'sh-tutorial-frames');
fs.rmSync(frames, { recursive: true, force: true });
fs.mkdirSync(frames, { recursive: true });
fs.mkdirSync(path.dirname(out), { recursive: true });

const FPS = 8;
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    localStorage.clear();
    localStorage.setItem('ms.settings', JSON.stringify({ transparentOn: false, skipOn: false, blindFollow: false, custom: [] }));
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style');
      // the card-back and the caption are the only motion we keep; the boot splash is skipped
      st.textContent = '#boot{display:none!important}';
      document.head.appendChild(st);
    });
  });
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__ms && window.__ms.demo, { timeout: 15000 });
  await wait(300);

  let recording = true;
  let frame = 0;
  const shots = (async () => {
    while (recording) {
      const name = path.join(frames, String(frame++).padStart(5, '0') + '.jpg');
      await page.screenshot({ path: name, type: 'jpeg', quality: 88 });
      await wait(Math.max(0, 1000 / FPS - 60));
    }
  })();

  // not awaited: the lesson runs until it ends, and evaluate would wait for all of it
  page.evaluate(() => { window.__ms.demo(); return true; }).catch(() => {});
  await wait(1500);

  // the driver: reads each caption for as long as a person needs, then moves on
  const readMs = text => Math.max(3500, (text.split(/\s+/).length) * 420 + 1200);
  let shownAt = 0, lastCap = '', swapped = false, tapped = null, quietSince = 0, done = false;
  const t0 = Date.now();
  while (!done && Date.now() - t0 < 240000) {
    // the rules card: read it for a few seconds, then Got it
    const rules = await page.evaluate(() => {
      const b = document.querySelector('#trOk');
      const m = document.querySelector('#modal, .modal');
      return !!(b && b.offsetParent !== null);
    });
    if (rules) { await wait(4500); await page.evaluate(() => document.querySelector('#trOk').click()); await wait(600); continue; }

    const s = await page.evaluate(() => {
      const cap = document.querySelector('#cap');
      const visible = cap && !cap.classList.contains('hidden');
      const btn = document.querySelector('#capNext');
      const btnShown = btn && !btn.classList.contains('hidden');
      const glow = document.querySelector('.card.glow');
      return {
        visible, text: visible ? document.querySelector('#capT').textContent : '',
        btnText: btnShown ? btn.textContent : '',
        glowId: glow ? glow.dataset.id : null,
        playShown: !!(document.querySelector('#bPlay') && !document.querySelector('#bPlay').classList.contains('hidden')),
        handIds: window.__ms.game() ? window.__ms.game().players[0].hand.map(c => c.id) : [],
        upIds: window.__ms.game() ? window.__ms.game().players[0].up.map(c => c.id) : []
      };
    });

    if (s.visible) {
      quietSince = 0;
      if (s.text !== lastCap) { lastCap = s.text; shownAt = Date.now(); }
      if (s.btnText === 'Lock in' && !swapped) {
        // show one swap, then lock in (the lesson asks for at least the act of swapping, not a fixed number)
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
      if (s.btnText === 'Continue' && Date.now() - shownAt >= readMs(lastCap)) {
        await page.evaluate(() => document.querySelector('#capNext').click());
        await wait(500);
        continue;
      }
    }

    // a tap step: the glowing card is played after a beat, so the viewer sees the glow first
    if (s.glowId && s.glowId !== tapped && Date.now() - shownAt >= 1800) {
      tapped = s.glowId;
      await page.evaluate(id => document.querySelector('.card[data-id="' + id + '"]').click(), s.glowId);
      await wait(900);
      await page.evaluate(() => { const b = document.querySelector('#bPlay'); if (b && !b.classList.contains('hidden')) b.click(); });
      await wait(900);
      continue;
    }

    // the lesson has ended when no caption has shown for a few seconds after the last step
    if (!s.visible) {
      if (!quietSince) quietSince = Date.now();
      if (Date.now() - quietSince > 4000 && swapped) done = true;
    }
    await wait(150);
  }

  recording = false;
  await shots;
  await wait(400);
  await browser.close();

  if (errors.length) console.error('page errors:', errors.join(' | '));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', path.join(frames, '%05d.jpg'),
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' });
  console.log('wrote', out, 'frames', frame, 'seconds', ((Date.now() - t0) / 1000).toFixed(0));
})().catch(e => { console.error(e); process.exit(1); });
