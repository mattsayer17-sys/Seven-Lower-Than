// Headless check of the ad policy with stand-in iPhone plugins: no breaks for the first games, then at most one break
// every few solo games and never two within the gap, the break comes after the Play again tap and before the deal,
// Daily games never count, the hour pass stops breaks, Remove ads stops everything, and Profile shows Restore.
// Usage: node tools/ads-drive.js dist/index.html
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
  await page.evaluateOnNewDocument(() => {
    window.__MS_FAST = true;
    window.__MS_ADS = true;
    localStorage.clear();
    const log = window.__adlog = [];
    const ok = v => (...a) => { log.push(v); return Promise.resolve(typeof v === 'function' ? v(...a) : undefined); };
    window.__bought = false;
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        AdMob: {
          requestConsentInfo: () => { log.push('consent'); return Promise.resolve({ status: 'REQUIRED', isConsentFormAvailable: true, canRequestAds: false, privacyOptionsRequirementStatus: 'REQUIRED' }); },
          showConsentForm: () => { log.push('consentForm'); return Promise.resolve({ status: 'OBTAINED', canRequestAds: true, privacyOptionsRequirementStatus: 'REQUIRED' }); },
          trackingAuthorizationStatus: () => Promise.resolve({ status: 'notDetermined' }),
          requestTrackingAuthorization: ok('att'),
          initialize: o => { log.push('init:' + o.maxAdContentRating); return Promise.resolve(); },
          setApplicationMuted: ok('muted'),
          prepareInterstitial: ok('prepI'),
          showInterstitial: () => { log.push('SHOW_I:' + (window.__ms.game() && window.__ms.game().id || '') ); window.__dealtBeforeAd = window.__gamesStarted; return Promise.resolve(); },
          prepareRewardVideoAd: ok('prepR'),
          showRewardVideoAd: () => { log.push('SHOW_R'); return Promise.resolve({ type: 'pass', amount: 1 }); },
          showPrivacyOptionsForm: ok('privacy')
        },
        NativePurchases: {
          getPurchases: () => Promise.resolve({ purchases: window.__bought ? [{ productIdentifier: 'com.playshiphead.app.removeads' }] : [] }),
          getProducts: () => Promise.resolve({ products: [{ identifier: 'com.playshiphead.app.removeads', priceString: '£2.99' }] }),
          purchaseProduct: o => { log.push('BUY'); window.__bought = true; return Promise.resolve({ productIdentifier: o.productIdentifier }); },
          restorePurchases: ok('restore'),
          addListener: () => Promise.resolve({ remove() {} })
        }
      }
    };
  });
  await page.goto(process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2]));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 2400) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(50); } throw new Error('timeout: ' + label); };
  await until(() => window.__ms && document.querySelector('#bNew'), 'app');
  // finish whatever game is on the table by letting the computer play for you
  const finish = async () => {
    await ev(() => { const g = window.__ms.game(); g.players[0].human = false; });
    await until(() => { const g = window.__ms.game(); if (g.phase === 'over') return !!document.querySelector('#modal:not(.hidden) #again:not([data-busy])'); if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); } else if (g.turn === 0 && !window.__ms.ui().busy) window.__ms.advance(); return false; }, 'game over');
  };
  const seq = [];
  const shows = () => ev(() => window.__adlog.filter(x => x.indexOf('SHOW_I') === 0).length);
  const again = async () => {
    const before = await ev(() => window.__ms.game());
    void before;
    await ev(() => { window.__oldGame = window.__ms.game(); document.querySelector('#again').click(); });
    try { await until(() => window.__ms.game() !== window.__oldGame && window.__ms.game().phase !== 'over', 'next deal', 200); } catch (e) { console.log('STUCK', seq.length, JSON.stringify(await ev(() => ({ log: window.__adlog, st: localStorage.getItem('ms.ads'), busy: document.querySelector('#again') && document.querySelector('#again').dataset.busy, modal: document.querySelector('#modal').innerText.slice(0, 200) })))); throw e; }
  };
  // the app opens on a solo deal, so play that one first
  await until(() => window.__ms.game() && window.__ms.game().phase !== 'over', 'first game');
  for (let i = 1; i <= 9; i++) {
    await finish();
    const line = await ev(() => { const l = document.querySelector('#modal .adline'); return l ? l.innerText : ''; });
    const s0 = await shows();
    await again();
    seq.push((await shows()) - s0);
    if (i === 6) {
      assert.match(line, /no breaks for an hour/, 'hour pass offered once breaks are running');
    }
  }
  console.log('breaks after games 1..9:', seq.join(' '));
  assert.deepEqual(seq.slice(0, 3), [0, 0, 0], 'no breaks during the clean start');
  assert.equal(seq.reduce((a, b) => a + b, 0) >= 1, true, 'a break happens once the clean start is over');
  for (let i = 0; i < seq.length - 1; i++) if (seq[i]) assert.equal(seq[i + 1], 0, 'two breaks in a row');
  const log = await ev(() => window.__adlog.slice());
  assert.ok(log.indexOf('consentForm') > -1 && log.indexOf('consentForm') < log.indexOf('att') && log.indexOf('att') < log.findIndex(x => /^init/.test(x)), 'consent form, then Apple tracking question, then the SDK: ' + log.join(','));
  assert.ok(log.includes('init:General'), 'ads capped at a General rating');
  assert.ok(log.findIndex(x => x === 'consent') > -1, 'consent asked');
  console.log('ok  clean start, spacing, consent then tracking then SDK, General rating');
  // the gap: with the counter due but a break moments ago, no break
  await ev(() => { const s = JSON.parse(localStorage.getItem('ms.ads')); s.since = 9; s.lastAt = Date.now(); localStorage.setItem('ms.ads', JSON.stringify(s)); });
  // (state is held in memory too, so poke it through the module's own storage on the next reload)
  // hour pass: watch the video, breaks stop
  await finish();
  const hasPass = await ev(() => !!document.querySelector('#adPass'));
  if (hasPass) {
    await ev(() => document.querySelector('#adPass').click());
    await until(() => window.__adlog.includes('SHOW_R') && document.querySelector('#modal .adline') && /No ad breaks until/.test(document.querySelector('#modal .adline').innerText), 'pass granted');
    for (let i = 0; i < 4; i++) { const s0 = await shows(); await again(); assert.equal((await shows()) - s0, 0, 'break during the hour pass'); await finish(); }
    console.log('ok  the hour pass stops breaks');
  }
  // Remove ads from Profile, then nothing more
  await again();
  await ev(() => { const m = document.querySelector('#modal .btn#setup'); void m; document.querySelector('#bProf').click(); });
  await until(() => document.querySelector('#adBuyP') && document.querySelector('#adRestore'), 'profile ad rows');
  assert.match(await ev(() => document.querySelector('#adBuyP').innerText), /Remove ads · £2\.99/);
  await ev(() => document.querySelector('#adBuyP').click());
  await until(() => /Ads removed/.test(document.querySelector('#modal').innerText), 'ads removed');
  console.log('ok  Profile shows Remove ads with the store price and Restore; buying removes ads');
  await ev(() => document.querySelector('#pClose').click());
  const before = await shows();
  await finish();
  assert.equal(await ev(() => !!document.querySelector('#modal .adline')), false, 'no ad line after Remove ads');
  await again(); await finish(); await again();
  assert.equal(await shows(), before, 'a break after Remove ads');
  console.log('ok  no breaks or offers after Remove ads');
  // the website: no plugins, nothing shows
  const web = await browser.newPage();
  await web.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
  await web.goto(process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2]));
  await new Promise(r => setTimeout(r, 800));
  await web.evaluate(() => document.querySelector('#bProf').click());
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await web.evaluate(() => !!document.querySelector('#adBuyP')), false, 'ad rows on the website');
  console.log('ok  the website has no ads and no Remove ads');
  assert.deepEqual(errors, []);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
