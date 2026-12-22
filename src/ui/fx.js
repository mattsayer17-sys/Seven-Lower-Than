import { $, table } from './dom.js';
import { spd, store } from './state.js';
import { RSYM } from './cards.js';
import { SFX } from './audio.js';
import { isSting } from './flow.js';

// ---------- effects speed: Normal, Fast or Off (settings), Off when the phone asks for reduced motion ----------
const reduced = () => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) {
    return false;
  }
};
const fxMode = () => reduced() ? 'off' : ['normal', 'fast', 'off'].includes(store.settings.motion) ? store.settings.motion : 'normal';
// Normal runs effects at 1.4x their base length so words and effects can be read (Matt's playtest, 22 Nov)
const fxK = () => fxMode() === 'fast' ? .7 : fxMode() === 'off' ? .35 : 1.4;
const fxOn = () => fxMode() !== 'off';
const kms = ms => Math.round(ms * fxK());
// Effects draw their own random numbers so they never shift the game's. keepStream advances Math.random exactly as the
// reference build's effects did (16 embers x4 on a burn, 18 debris x4 on a 10+ pick-up), so new-game seeds and CPU timing
// stay identical to src/reference.html and tools/compare.js keeps proving there is no behaviour change.
let fxSeed = (Date.now() ^ 0x5bd1e995) >>> 0;
const rnd = () => {
  fxSeed = fxSeed + 0x6D2B79F5 | 0;
  let t = Math.imul(fxSeed ^ fxSeed >>> 15, 1 | fxSeed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const keepStream = n => {
  for (let i = 0; i < n; i++) Math.random();
};
// CSS reads --fxk so every effect animation runs at the same speed as its timers.
function applyMotion() {
  document.documentElement.style.setProperty('--fxk', String(fxK()));
  document.documentElement.dataset.fx = fxMode();
}

// ---------- effects: motion that explains play ----------
const fxEl = () => $('#fx');

function relPos(el) {
  const r = el.getBoundingClientRect(),
    t = table.getBoundingClientRect();
  return {
    x: r.left - t.left + r.width / 2,
    y: r.top - t.top + r.height / 2
  };
}

const seatEl = i => i === 0 ? $('#lblMe') : $('#lblP' + i);

function addFx(cls, x, y, html, ms, css) {
  const d = document.createElement('div');
  d.className = cls;
  d.style.left = x + 'px';
  d.style.top = y + 'px';
  if (css) d.style.cssText += ';' + css;
  if (html) d.textContent = html;
  fxEl().appendChild(d);
  setTimeout(() => d.remove(), kms(ms || 1200));
  return d;
}

// Burn: the pile catches fire where it sits (a flash, then flames rise off the cards), then it crumbles to ash on its way to the burn pile.
// burnFx runs when the 10 lands; burnAway runs when the cards leave the pile (flow.js holds them there for 1.2 s).
function burnFx() {
  const L = store.lastL;
  if (!L) return;
  const cw = store.cw,
    ch = store.ch,
    x = L.pileX,
    y = L.centerCy,
    hit = 120; // 14 Dec: nothing falls from above; the pile catches where it sits
  // impact: a burst of light and heat where it lands
  addFx('blast', x, y, '', 700, 'width:' + (cw * 2.2).toFixed(0) + 'px;height:' + (cw * 2.2).toFixed(0) + 'px;animation-delay:' + kms(0) + 'ms');
  // the pile goes up: a glow of heat over it, and tongues of flame licking upwards, overlapping so they read as one fire
  addFx('heat', x, y, '', 1000, 'width:' + (cw * 1.7).toFixed(0) + 'px;height:' + (ch * 1.3).toFixed(0) + 'px;animation-delay:' + kms(hit) + 'ms');
  for (let i = 0; i < 11; i++) {
    const f = (i + .5) / 11 - .5,
      w = cw * (.38 + rnd() * .18) * (1 - Math.abs(f) * .55);
    addFx('flame', x + f * cw * 1.0, y + ch * (.18 - (.5 - Math.abs(f)) * .25), '', 1000, 'width:' + w.toFixed(0) + 'px;height:' + w.toFixed(0) + 'px;--sw:' + ((rnd() * 2 - 1) * 6).toFixed(0) + 'px;animation-delay:' + kms(hit + 20 + (rnd() * 180 | 0)) + 'ms');
  }
  for (let k = 0; k < 14; k++) addFx('ember', x + (rnd() * 2 - 1) * cw * .6, y - ch * .1, '', 1100, '--dx:' + ((rnd() * 2 - 1) * cw * .6).toFixed(0) + 'px;animation-delay:' + kms(hit + (rnd() * 450 | 0)) + 'ms');
  for (let k = 0; k < 4; k++) addFx('smoke', x + (rnd() * 2 - 1) * cw * .4, y - ch * .25, '', 1500, 'width:' + (cw * (.55 + rnd() * .3)).toFixed(0) + 'px;height:' + (cw * (.55 + rnd() * .3)).toFixed(0) + 'px;animation-delay:' + kms(hit + 300 + k * 90) + 'ms');
}

// The charred pile leaves for the burn pile: a trail of ash and embers follows it there and it crumbles as it goes.
function burnAway() {
  const L = store.lastL;
  if (!L || !fxOn()) return;
  const cw = store.cw,
    x0 = L.pileX,
    x1 = L.pileX + cw * L.gap,
    y = L.centerCy;
  for (let i = 0; i < 16; i++) {
    const f = rnd();
    addFx(i % 3 ? 'ash' : 'ember', x0 + (x1 - x0) * f + (rnd() * 2 - 1) * cw * .25, y + (rnd() * 2 - 1) * cw * .3, '', 900, '--dx:' + ((rnd() * 2 - 1) * cw * .4).toFixed(0) + 'px;animation-delay:' + kms(f * 220 + (rnd() * 120 | 0)) + 'ms');
  }
}

// STINGER in flame lettering, once, over the pile, where every player is looking on their own screen.
function stingerWord(word = 'STINGER') {
  const L = store.lastL;
  const sy = L.centerCy - store.ch * .1;
  addFx('stung', L.pileX, sy, word, 1150);
  return sy;
}

// Stung: STINGER bursts into flame over the pile and the stung player's seat pulses red.
function stungFx(i) {
  const L = store.lastL,
    s = seatEl(i);
  if (s) {
    s.classList.remove('stungseat');
    void s.offsetWidth;
    s.classList.add('stungseat');
    setTimeout(() => s.classList.remove('stungseat'), kms(900));
  }
  if (!L) return;
  const sy = stingerWord('STUNG!');
  if (s) {
    const target = relPos(s);
    addFx('sting-flight', L.pileX, sy, '', 460,
      '--dx:' + (target.x - L.pileX) + 'px;--dy:' + (target.y - sy) + 'px').innerHTML = RSYM.stinger;
  }
  for (let k = 0; k < 12; k++) {
    const dx = (rnd() * 2 - 1) * store.cw * .5;
    addFx('ember', L.pileX + (rnd() * 2 - 1) * store.cw * .9, sy + store.ch * .12, '', 900, '--dx:' + dx.toFixed(0) + 'px;animation-delay:' + kms(rnd() * 200 | 0) + 'ms');
  }
  SFX.stung(i === 0);
}

function skipFx(i) {
  const s = seatEl(i);
  if (!s) return;
  const p = relPos(s);
  s.classList.remove('skipfx');
  void s.offsetWidth;
  s.classList.add('skipfx');
  setTimeout(() => s.classList.remove('skipfx'), kms(800));
  addFx('ftag skip', p.x, p.y, 'SKIP', 1000);
  addFx('slash', p.x - 60, p.y, '', 700);
}

function pickFx(i, n, wait = 0) {
  const s = seatEl(i);
  if (!s) return;
  const p = relPos(s);
  if (n >= 10) return bigPick(i, n, p, wait);
  if (n > 1) addFx('ftag pick', p.x, p.y, '+' + n + ' cards', 1050);
}

// The counter and real card flights share one bounded timeline, even for a full deck.
export function pickupTiming(n) {
  const speed = ms => spd(store.settings.motion === 'fast' ? Math.round(ms * .68) : ms);
  return { flight: speed(400), spread: speed(Math.min(990, (n - 1) * 85)) };
}

function bigPick(i, n, p, wait = 0, sting = false) {
  const L = store.lastL;
  const x = L ? (p.x + L.pileX) / 2 : p.x;
  const y = L ? (p.y + L.centerCy) / 2 : p.y;
  const { flight, spread } = pickupTiming(n);
  const game = store.game;
  const gen = store.gen;
  const run = () => {
    if (game !== store.game || gen !== store.gen || !fxOn()) return;
    const badge = addFx('pickup-count', x, y, '+0', 3000);
    badge.dataset.seat = String(i);
    const start = performance.now();
    const tick = now => {
      if (!badge.isConnected) return;
      if (game !== store.game || gen !== store.gen || !fxOn()) return badge.remove();
      const elapsed = now - start;
      const arrived = 1 + Math.floor((elapsed - flight * .875) * (n - 1) / spread);
      const label = '+' + Math.min(n, Math.max(0, arrived));
      if (badge.textContent !== label) badge.textContent = label;
      if (arrived < n) requestAnimationFrame(tick);
      else {
        badge.classList.add('settled');
        setTimeout(() => badge.remove(), kms(520));
      }
    };
    requestAnimationFrame(tick);
    if (!sting) SFX.boom('big');
  };
  if (wait) setTimeout(run, wait);
  else run();
}

function lockFx() {
  const lk = $('#lock'),
    L = store.lastL;
  lk.classList.remove('snap');
  void lk.offsetWidth;
  lk.classList.add('snap');
  if (L) addFx('glowring', L.pileX, L.centerCy - store.ch * .5 - 10, '', 650, 'width:' + store.cw * .9 + 'px;height:' + store.cw * .9 + 'px;border-color:#e58b7a;box-shadow:0 0 18px 4px rgba(229,139,122,.55)');
}

function fxForEvent(ev) {
  const picked = ev.forced ? ev.forced.count : ev.type === 'pickup' ? ev.count : ev.type === 'blind' && !ev.success ? ev.picked : 0;
  if (ev.burned) keepStream(64);
  if (picked >= 10) keepStream(72);
  if (!fxOn()) return;
  if (ev.burned) burnFx();
  if (ev.skipped != null) (ev.skippedAll || [ev.skipped]).forEach(skipFx);
  if (isSting(ev) && !ev.burned) {
    lockFx();
    if (store.lastL) stingerWord();
  }
  if (ev.stung) {
    stungFx(ev.pi);
    const n = ev.type === 'pickup' ? ev.count : ev.picked;
    const st = seatEl(ev.pi);
    if (n >= 10 && st) return bigPick(ev.pi, n, relPos(st), 0, true);
    if (n > 1 && st) {
      const p = relPos(st);
      addFx('ftag pick', p.x, p.y, '+' + n + ' cards', 1050);
    }
    return;
  }
  if (ev.forced) pickFx(ev.forced.pi, ev.forced.count, spd(1100));else if (ev.type === 'pickup') pickFx(ev.pi, ev.count);else if (ev.type === 'blind' && !ev.success) pickFx(ev.pi, ev.picked);
}

// ---------- how to play: an animated walkthrough on the real screens ----------

// For the test driver and screenshots: fire one effect without playing to it.
const fxTest = {
  burn: burnFx,
  stung: stungFx,
  sting: id => { const el = store.els[id]; if (el) el.classList.add('stinging'); },
  ghost: id => { const el = store.els[id]; if (el) el.classList.add('ghosting'); }
};

export { applyMotion, burnAway, fxForEvent, fxOn, fxTest, pickFx };
