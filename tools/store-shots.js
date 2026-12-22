'use strict';
// App Store screenshots: plays scenes from the real build (dist/index.html) on an iPhone-sized screen and frames
// each with a headline. Output: store/screenshots/6.9/NN-name.png at 1320x2868 (Apple's 6.9-inch size), plus the raw
// captures in store/screenshots/raw/. Run: npm run build && node tools/store-shots.js
const path = require('path');
const fs = require('fs');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..');
const OUT = process.env.SHOT_OUT || path.join(ROOT, 'store', 'screenshots');
const pad = process.argv.includes('--ipad');
const [W,H,DPR] = pad ? [1032,1376,2] : [440,956,3]; // 1320 x 2868
const CHROME = process.env.CHROME || process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));

// Each shot: how to set the table, what to tap, how long to wait, and the headline that frames it.
const SHOTS = [
  { k: 'deal', head: 'First out wins', sub: 'Play your hand, then your face-up cards. The last three are blind.', prep: async p => {
    await p.click('#hHow'); await p.click('#pmWatch');
    await p.waitForSelector('#capNext:enabled', {visible:true});
    await p.click('#capNext');
    await sleep(900);
  } },
  { k: 'pair', head: 'Play one or both', sub: 'Tap each Queen you want to play. Tap again to deselect.', scene: 0, tap: 'Q', wait: 700 },
  { k: 'burn', head: 'Burn the pile', sub: 'A 10 clears the table and gives you another turn.', scene: 3, tap: '10', play: true, wait: 500 },
  { k: 'rules', head: 'Your house rules', sub: 'Choose which cards skip, sting or turn invisible. Share your rules with a code.', prep: async p => {
    await p.click('#hPlay');
    await p.click('[data-format=house]');
    await p.click('#pickRules');
  } },
  { k: 'flip', head: 'One last flip', sub: 'Will your final card beat the pile or bring it all back?', scene: 5, tapDown: true },
  { k: 'friends', head: 'Play with friends', sub: 'Invite friends with a link or table code. Play with up to five people.', prep: async p => {
    await p.click('#hPlay');
    await p.click('#mode button[data-m="online"]');
  } }
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function capture(browser, shot) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const url = process.env.AUDIT_URL || 'http://localhost:3000/';
  await page.setRequestInterception(true);
  page.on('request', r => !r.url().startsWith('http') || new URL(r.url()).origin === new URL(url).origin ? r.continue() : r.abort());
  await page.goto(url + (shot.scene != null ? '?show' : ''));
  await page.evaluate(()=>document.querySelector('#boot')?.click());
  await page.waitForSelector('#boot', {hidden:true});
  await page.waitForSelector(shot.scene != null ? '#showbar button' : '#hPlay', {visible:true});
  await page.addStyleTag({content:'#toast{display:none!important}'});
  if (shot.scene != null) {
    await page.evaluate(() => { Object.assign(window.__ms.prof().flags, {welcomed:true,knowAsked:true}); document.querySelector('#modal').classList.add('hidden'); });
    await page.evaluate(i => document.querySelectorAll('#showbar button')[i].click(), shot.scene);
    await sleep(600);
    await page.evaluate(() => { const b = document.querySelector('#showbar'); if (b) b.remove(); });
  }
  if (shot.tap) {
    await page.evaluate(r => { const g = window.__ms.game(); const c = g.players[0].hand.find(x => x.rank === r); document.querySelector('#cards .card[data-id="' + c.id + '"]').click(); }, shot.tap);
    if (shot.k === 'pair') await page.evaluate(() => {
      const other = window.__ms.game().players[0].hand.find(c => c.rank === 'Q' && !window.__ms.ui().sel.includes(c.id));
      document.querySelector('#cards .card[data-id="' + other.id + '"]').click();
    });
    if (shot.play) { await sleep(250); await page.evaluate(() => { const b = document.querySelector('#bPlay'); if (b && !b.disabled) b.click(); }); }
  }
  if (shot.tapDown) await page.evaluate(() => { const g = window.__ms.game(); const c = g.players[0].down[0]; document.querySelector('.card[data-id="' + c.id + '"]').click(); });
  if (shot.prep) await shot.prep(page);
  if (shot.tapDown) {
    await page.waitForSelector('.card.big.ok', {visible:true,timeout:8000});
    await sleep(100);
  } else await sleep(shot.wait || 550);
  // the status line keeps its tip text out of the picture
  await page.evaluate(() => { const s = document.querySelector('#showbar'); if (s) s.remove(); });
  if (shot.scene != null && await page.$('#modal:not(.hidden)')) throw Error('Overlay hiding '+shot.k);
  if (shot.k === 'pair' && !(await page.$eval('#bPlay', el=>el.offsetWidth && el.textContent.includes('2')))) throw Error('Pair missing');
  const raw = path.join(OUT, 'raw', (pad ? 'ipad-' : '') + shot.k + '.png');
  await page.screenshot({ path: raw });
  await context.close();
  return raw;
}

// Frame: brand felt, headline in Bodoni-style display type, the screen in a rounded device outline.
async function frame(browser, raw, shot, n) {
  const page = await browser.newPage();
  await page.setViewport({ width: W*DPR, height: H*DPR, deviceScaleFactor: 1 });
  const img = 'data:image/png;base64,' + fs.readFileSync(raw).toString('base64');
  await page.setContent(`<!doctype html><html><head><style>
    html,body{margin:0;width:1320px;height:2868px;overflow:hidden}
    body{background:radial-gradient(120% 70% at 50% 0%,#1d3166 0%,#13224a 45%,#0b1530 100%);font-family:"Inter Display","Inter Tight","Inter","Helvetica Neue",Arial,sans-serif;color:#f3ecdc;display:flex;flex-direction:column;align-items:center}
    h1{margin:112px 60px 0;font-size:108px;line-height:1.02;font-weight:800;text-align:center;letter-spacing:-2px;color:#e3c58e}
    p{margin:34px 110px 0;font:500 50px/1.3 "Inter","Helvetica Neue",Arial,sans-serif;color:#f3ecdc;opacity:.86;text-align:center}
    .dev{position:absolute;top:480px;width:1060px;height:2304px;border-radius:68px;border:14px solid #0b0b0c;box-shadow:0 0 0 4px #c9a56a,0 40px 120px rgba(0,0,0,.55);overflow:hidden;background:#000}
    .dev img{width:100%;height:100%;object-fit:cover;object-position:top}
    ${pad ? 'html,body{width:2064px;height:2752px}h1{margin-top:70px;font-size:115px}p{margin:24px 175px 0;font-size:52px}.dev{top:405px;width:1670px;height:2227px;border-radius:54px}.dev img{object-fit:fill}' : ''}
  </style></head><body><h1>${shot.head}</h1><p>${shot.sub}</p><div class="dev"><img src="${img}"></div></body></html>`);
  await page.evaluate(async () => {
    await document.images[0].decode();
    if (document.querySelector('p').getBoundingClientRect().bottom > 450) throw Error('Headline overflow');
  });
  const out = path.join(OUT, pad?'13':'6.9', String(n).padStart(2, '0') + '-' + shot.k + '.png');
  await page.screenshot({ path: out });
  await page.close();
  return out;
}

(async () => {
  fs.mkdirSync(path.join(OUT, 'raw'), { recursive: true });
  fs.mkdirSync(path.join(OUT, pad ? '13' : '6.9'), { recursive: true });
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
  let n = 1;
  for (const s of SHOTS) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(s.k)) { n++; continue; }
    const raw = await capture(browser, s);
    console.log('wrote', path.relative(ROOT, await frame(browser, raw, s, n++)));
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
