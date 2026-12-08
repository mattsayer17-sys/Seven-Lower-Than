// Ads and Remove ads (iPhone app only). Everything here is a no-op on the website.
//
// The policy, in plain words (Matt, 8 Dec: earn without spoiling the game):
// - Never during a game, never in a friends game, never around the Daily. Breaks only happen when you tap Play again
//   after a solo game, before the next deal, so no card tap can ever be blocked or lost.
// - New players get a clean start (no breaks for the first few games), then at most one break every few games,
//   never two within minutes of each other.
// - Watching one optional video buys an hour with no breaks. Remove ads is a one-off purchase, offered once, quietly.
// - Ads are capped at a General (family) content rating, and AdMob's sensitive categories are blocked in the account.
import CFG from '../ads-config.js';

const cap = () => window.Capacitor;
const plug = n => { const c = cap(); return c && c.Plugins ? c.Plugins[n] : null; };
const native = () => { const c = cap(); return !!(c && c.isNativePlatform && c.isNativePlatform()); };
const KEY = 'ms.ads';

let st = { games: 0, since: 0, lastAt: 0, breaks: 0, passUntil: 0, free: false, offered: false };
try { st = Object.assign(st, JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { /* fresh */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };

let ready = null, consentOk = false, privacyReq = false, loaded = { i: false, r: false }, product = null;
const AD = () => plug('AdMob'), IAP = () => plug('NativePurchases');
const enabled = () => CFG.enabled || window.__MS_ADS === true; // __MS_ADS: test hook only
export const adsOn = () => enabled() && native() && !!AD() && !st.free;
export const adFree = () => st.free;
const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);

// Start-up: check for an earlier Remove ads purchase (a reinstall or a new phone restores it silently). Ads themselves
// are not started yet: the consent form and Apple's tracking question wait until the first break is actually due.
export function initAds() {
  if (!native()) return;
  const P = IAP();
  if (P) {
    P.getPurchases({ productType: 'inapp' }).then(r => { if ((r && r.purchases || []).some(t => t.productIdentifier === CFG.removeAdsProduct && !t.revocationDate)) grant(); }).catch(() => {});
    if (P.addListener) P.addListener('transactionUpdated', t => { if (t && t.productIdentifier === CFG.removeAdsProduct) { if (t.revocationDate) { st.free = false; keep(); } else grant(); } });
    P.getProducts({ productIdentifiers: [CFG.removeAdsProduct], productType: 'inapp' }).then(r => { product = r && r.products && r.products[0] || null; }).catch(() => {});
  }
}

function grant() { st.free = true; keep(); }

// Consent (Google's form, shown only where the law needs it: UK, EU, some US states), then Apple's tracking question,
// then the ads SDK. Runs once, the first time a break is due, never at launch.
function start() {
  if (ready) return ready;
  const A = AD();
  ready = (async () => {
    try {
      let info = await A.requestConsentInfo();
      if (info && info.isConsentFormAvailable && info.status === 'REQUIRED') info = await A.showConsentForm();
      consentOk = !info || info.canRequestAds !== false;
      privacyReq = !!info && info.privacyOptionsRequirementStatus === 'REQUIRED';
      try {
        const t = await A.trackingAuthorizationStatus();
        if (t && t.status === 'notDetermined') await A.requestTrackingAuthorization();
      } catch (e) { /* older iOS: no tracking question */ }
      await A.initialize({ initializeForTesting: CFG.testing, maxAdContentRating: 'General', tagForChildDirectedTreatment: false, tagForUnderAgeOfConsent: false });
      try { A.setApplicationMuted && A.setApplicationMuted({ muted: true }); } catch (e) { /* not on every SDK */ }
      return consentOk;
    } catch (e) { return false; }
  })();
  return ready;
}

function preload() {
  const A = AD();
  if (!loaded.i) A.prepareInterstitial({ adId: CFG.interstitial, isTesting: CFG.testing }).then(() => { loaded.i = true; }).catch(() => {});
  if (!loaded.r) A.prepareRewardVideoAd({ adId: CFG.rewarded, isTesting: CFG.testing }).then(() => { loaded.r = true; }).catch(() => {});
}

// A solo game ended (called from the end screen). Daily and online games are not counted.
export function gameEnded(g) {
  if (!g || g.online || (g.meta && g.meta.daily) || g._adCounted) return;
  g._adCounted = true;
  st.games++; st.since++; keep();
  // warm up a little before the first break is due, so it shows instantly instead of making anyone wait
  if (adsOn() && st.games >= CFG.graceGames - 1) start().then(ok => { if (ok) preload(); });
}

const due = () => adsOn() && st.games >= CFG.graceGames && st.since >= CFG.everyGames && Date.now() - st.lastAt >= CFG.minGapMs && Date.now() >= st.passUntil;

// Tap on Play again: show a break if one is due and ready, then deal. Never waits more than a moment for an ad.
export async function beforeNextDeal() {
  if (!due()) return;
  const ok = await timeout(start(), 2500);
  if (!ok || !loaded.i) { if (ok) preload(); return; }
  try {
    loaded.i = false;
    await timeout(AD().showInterstitial(), 60e3);
    st.since = 0; st.lastAt = Date.now(); st.breaks++; keep();
  } catch (e) { /* no fill: carry on */ }
  preload();
}

// The quiet line on a solo end screen: the hour pass when breaks are running, Remove ads once after a couple of breaks.
export function endLineHTML(g) {
  if (!adsOn() || !g || g.online || (g.meta && g.meta.daily) || st.games < CFG.graceGames) return '';
  const bits = [];
  if (Date.now() < st.passUntil) bits.push('<span class="adnote">No ad breaks until ' + new Date(st.passUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + '</span>');
  else if (loaded.r) bits.push('<button class="linkbtn" id="adPass">Watch one video, then no breaks for an hour</button>');
  if (st.breaks >= CFG.offerAfterBreaks && !st.offered) bits.push('<button class="linkbtn" id="adBuy">Remove ads' + (product ? ' for ' + product.priceString : '') + '</button>');
  return bits.length ? '<p class="adline">' + bits.join(' · ') + '</p>' : '';
}

export function wireEndLine(refresh) {
  const p = document.getElementById('adPass');
  if (p) p.onclick = async () => {
    p.disabled = true;
    try {
      loaded.r = false;
      const reward = await AD().showRewardVideoAd();
      if (reward) { st.passUntil = Date.now() + CFG.passMs; keep(); }
    } catch (e) { /* closed early or no fill: no pass */ }
    preload(); refresh && refresh();
  };
  const b = document.getElementById('adBuy');
  if (b) { st.offered = true; keep(); b.onclick = () => buy().then(() => refresh && refresh()); }
}

// Remove ads: Apple's own purchase sheet. Restore is in Profile (Apple requires a Restore button).
export async function buy() {
  const P = IAP();
  if (!P) return false;
  try {
    const t = await P.purchaseProduct({ productIdentifier: CFG.removeAdsProduct, productType: 'inapp', quantity: 1 });
    if (t && t.productIdentifier === CFG.removeAdsProduct) { grant(); return true; }
  } catch (e) { /* cancelled */ }
  return false;
}

export async function restore() {
  const P = IAP();
  if (!P) return false;
  try {
    await P.restorePurchases();
    const r = await P.getPurchases({ productType: 'inapp' });
    if ((r && r.purchases || []).some(t => t.productIdentifier === CFG.removeAdsProduct && !t.revocationDate)) { grant(); return true; }
  } catch (e) { /* offline */ }
  return false;
}

// Profile rows: Remove ads / Restore, and Privacy choices where the consent law gives players the right to change them.
export function profileHTML() {
  if (!enabled() || !native() || !IAP()) return '';
  const rows = st.free
    ? '<p class="note">Ads removed. Thank you for supporting Shiphead.</p>'
    : '<div class="btns adbtns"><button class="btn" id="adBuyP">Remove ads' + (product ? ' · ' + product.priceString : '') + '</button><button class="btn" id="adRestore">Restore purchase</button></div>';
  return '<h3>Ads</h3><p class="note">Ads only appear between solo games, never in friends games or the Daily.</p>' + rows + (privacyReq ? '<p class="legal"><button class="linkbtn" id="adPrivacy">Ad privacy choices</button></p>' : '');
}

export function wireProfile(refresh) {
  const b = document.getElementById('adBuyP'), r = document.getElementById('adRestore'), pv = document.getElementById('adPrivacy');
  if (b) b.onclick = () => buy().then(refresh);
  if (r) r.onclick = async () => { r.disabled = true; r.textContent = 'Checking…'; const ok = await restore(); r.textContent = ok ? 'Restored' : 'Nothing to restore'; if (ok) refresh(); };
  if (pv) pv.onclick = () => { try { AD().showPrivacyOptionsForm(); } catch (e) { /* not required here */ } };
}

// test hook for the drive scripts
export const __adsState = () => st;
