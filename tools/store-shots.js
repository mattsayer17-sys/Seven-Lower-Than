'use strict';
// App Store screenshots: plays scenes from the real build (dist/index.html) on an iPhone-sized screen and frames
// each with a headline. Output: store/screenshots/6.9/NN-name.png at 1320x2868 (Apple's 6.9-inch size), plus the raw
// captures in store/screenshots/raw/. Run: npm run build && node tools/store-shots.js
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'store', 'screenshots');
const W = 440, H = 956, DPR = 3; // 1320 x 2868
const CHROME = process.env.CHROME || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));

// Each shot: how to set the table, what to tap, how long to wait, and the headline that frames it.
const SHOTS = [
  { k: 'deal', head: 'Your house rules', sub: 'Every group plays its own way. Set the rules, deal and go', prep: async p => { await p.evaluate(() => window.__ms.welcome()); await sleep(900); } },
  { k: 'pair', head: 'Pairs lift together', sub: 'Pick a card and its matches rise. One tap plays them all', scene: 1, tap: 'Q', wait: 700 },
  { k: 'burn', head: 'Ten burns the pile', sub: 'Fireball, crackle, ash. Never gets old', scene: 3, tap: '10', play: true, wait: 900 },
  { k: 'rules', head: 'Your rules, your table', sub: 'Stingers, skips, invisible cards and more. Switch them on or off', prep: async p => { await p.evaluate(() => { document.querySelector('#bNew').click(); }); await sleep(500); await p.evaluate(() => { const t = document.querySelector('#tabRules'); if (t) t.click(); }); await sleep(600); } },
  { k: 'flip', head: 'The final flip', sub: 'Last card, face down. Heartbeat. Turn it over', scene: 5, tapDown: true, wait: 3900 },
  { k: 'friends', head: 'Play friends online', sub: 'Send a link, they sit straight down. No sign-up', prep: async p => { await p.evaluate(() => { document.querySelector('#bNew').click(); }); await sleep(500); await p.evaluate(() => { const b = document.querySelector('#mode button[data-m="online"]'); if (b) b.click(); }); await sleep(600); } }
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function capture(browser, shot) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  await page.goto('file://' + path.join(ROOT, 'dist', 'index.html') + (shot.scene != null ? '?show' : ''));
  await page.waitForFunction(() => window.__ms && window.__ms.game() && !window.__ms.ui().busy, { timeout: 20000 });
  await page.addStyleTag({ content: '#toast{display:none!important}' }); // achievement toasts stay out of the pictures
  await sleep(2500); // the opening deal
  await page.evaluate(() => { const m = document.querySelector('#modal'); if (m) m.classList.add('hidden'); const c = document.querySelector('#coach'); if (c) c.remove(); });
  if (shot.scene != null) {
    await page.evaluate(i => document.querySelectorAll('#showbar button')[i].click(), shot.scene);
    await sleep(600);
    await page.evaluate(() => { const b = document.querySelector('#showbar'); if (b) b.remove(); });
  }
  if (shot.tap) {
    await page.evaluate(r => { const g = window.__ms.game(); const c = g.players[0].hand.find(x => x.rank === r); document.querySelector('#cards .card[data-id="' + c.id + '"]').click(); }, shot.tap);
    if (shot.play) { await sleep(250); await page.evaluate(() => { const b = document.querySelector('#bPlay'); if (b && !b.disabled) b.click(); }); }
  }
  if (shot.tapDown) await page.evaluate(() => { const g = window.__ms.game(); const c = g.players[0].down[0]; document.querySelector('.card[data-id="' + c.id + '"]').click(); });
  if (shot.prep) await shot.prep(page);
  await sleep(shot.wait || 300);
  // the status line keeps its tip text out of the picture
  await page.evaluate(() => { const s = document.querySelector('#showbar'); if (s) s.remove(); });
  const raw = path.join(OUT, 'raw', shot.k + '.png');
  await page.screenshot({ path: raw });
  await page.close();
  return raw;
}

// Frame: brand felt, headline in Bodoni-style display type, the screen in a rounded device outline.
async function frame(browser, raw, shot, n) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1320, height: 2868, deviceScaleFactor: 1 });
  const img = 'data:image/png;base64,' + fs.readFileSync(raw).toString('base64');
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:1320px;height:2868px;overflow:hidden}
    body{background:radial-gradient(120% 70% at 50% 0%,#1d3166 0%,#13224a 45%,#0b1530 100%);font-family:"Inter Display","Inter Tight","Inter","Helvetica Neue",Arial,sans-serif;color:#f3ecdc;display:flex;flex-direction:column;align-items:center}
    h1{margin:150px 80px 0;font-size:112px;line-height:1.02;font-weight:800;text-align:center;letter-spacing:-2px;color:#e3c58e}
    p{margin:34px 110px 0;font:500 50px/1.3 "Inter","Helvetica Neue",Arial,sans-serif;color:#f3ecdc;opacity:.86;text-align:center}
    .dev{margin-top:96px;width:1060px;height:2304px;border-radius:120px;border:14px solid #0b0b0c;box-shadow:0 0 0 4px #c9a56a,0 40px 120px rgba(0,0,0,.55);overflow:hidden;background:#000}
    .dev img{width:100%;height:100%;object-fit:cover;object-position:top}
  </style></head><body><h1>${shot.head}</h1><p>${shot.sub}</p><div class="dev"><img src="${img}"></div></body></html>`);
  await sleep(300);
  const out = path.join(OUT, '6.9', String(n).padStart(2, '0') + '-' + shot.k + '.png');
  await page.screenshot({ path: out });
  await page.close();
  return out;
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
  fs.mkdirSync(path.join(OUT, '6.9'), { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  let n = 1;
  for (const s of SHOTS) {
    const raw = await capture(browser, s);
    console.log('wrote', path.relative(ROOT, await frame(browser, raw, s, n++)));
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
