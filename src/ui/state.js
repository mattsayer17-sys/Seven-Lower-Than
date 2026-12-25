import { BACKS, backURI } from './deck-art.mjs';
import Presets from '../presets.js';
import Shed from '../engine.js';
import { table } from './dom.js';

// Everything the modules share and reassign lives here. Import it, read and write store.x.
export const store = {
  game: null,
  els: {},
  cw: 70,
  ch: 98,
  lastL: null,
  gen: 0,
  ui: {},
  settings: {
    haptic: true,
    fast: false,
    motion: 'normal',
    mode: 'cpu',
    format: 'classic',
    saved: [],
    sevensLower: true,
    // the standard rules out of the box (Matt, 6 Dec): 2 resets, 7 lower (a 7 can go on a 7), 8 skips a go, 10 burns
    // except on a 7, ace high, four of a kind burns. Anything else is a house rule the player switches on, remembered on the device
    transparentOn: false,
    lowerRank: '7',
    transparentRank: '4',
    skipOn: true,
    stingerRank: '3',
    skipRank: '8',
    fourBurns: true,
    blindFollow: true, // face-down follow-up is standard; the player taps to try it (Matt, 6 Dec)
    players: 2,
    felt: 'green',
    custom: [],
    oneTap: false,
    tips: true,
    ruleHints: true,
    hostRules: 'mine',
    sound: true,
    chat: true,
    back: 'shiphead',
    cb: false,
    cpu: ['normal', 'normal', 'normal', 'normal']
  },
  stats: {
    w: 0,
    m: 0
  },
  P: {
    cur: null,
    list: []
  },
  tour: null,
  demo: null,
  table: null
};

const SYM = {
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣'
};

const FELTS = {
  green: ['#1c7050', '#10503a', '#082d21'],
  burgundy: ['#86243d', '#5a162b', '#2f0b18'],
  navy: ['#24558a', '#173a66', '#0a2040'],
  slate: ['#4a5362', '#2e3540', '#171b22']
};

const FAST = !!window.__MS_FAST;

function applyBack() {
  if (!BACKS[store.settings.back]) store.settings.back = 'shiphead';
  table.style.setProperty('--backimg', backURI(store.settings.back));
}

const SKILL = {
  easy: .4,
  normal: .10,
  hard: .02
};

const applySkill = () => {
  if (store.game) store.game.players.slice(1).forEach((p, i) => {
    const meta = store.game.meta;
    if (meta?.online) return;
    p.rp = meta?.daily || meta?.tour ? SKILL.normal : SKILL[store.settings.cpu[i]];
  });
};

const save = () => {
  if (store.erased) return;
  try {
    localStorage.setItem('ms.settings', JSON.stringify(store.settings));
    localStorage.setItem('ms.stats', JSON.stringify(store.stats));
    localStorage.setItem('ms.profiles', JSON.stringify(store.P));
  } catch (e) {}
};
// ---------- sound and haptics (synthesised, no files) ----------

export const spd = ms => FAST ? Math.min(ms, 30) : store.settings.fast ? Math.round(ms * .45) : ms;

const later = (fn, ms) => {
  const g0 = store.gen;
  return setTimeout(() => {
    if (g0 === store.gen) fn();
  }, spd(ms));
};

const who = i => store.game.players[i].name;

const ordinal = n => ['1st', '2nd', '3rd', '4th', '5th'][n - 1];

const label = c => c.rank === 'Joker' ? 'Joker' : c.rank + SYM[c.suit];

function applyCB() {
  applyBack();
  table.classList.toggle('cb', !!store.settings.cb);
}

function applyFelt() {
  const f = FELTS[store.settings.felt];
  table.style.setProperty('--f1', f[0]);
  table.style.setProperty('--f2', f[1]);
  table.style.setProperty('--f3', f[2]);
}

// ---------- card drawing ----------

export let loadedSettings = false;
try {
  const s = JSON.parse(localStorage.getItem('ms.settings') || 'null');
  if (s) {
    loadedSettings = true;
    if (!['classic','extreme','house'].includes(s.format)) {
      s.format = s.custom?.length || s.transparentOn || s.skipOn===false || s.skipRank && s.skipRank!=='8' || s.fourBurns===false || s.blindFollow===false ? 'house' : 'classic';
    }
    store.settings = Object.assign(store.settings, s);
    // 21 Nov 2026: the house card back replaces the old red default once (a back someone picked stays)
    if (!s.backV) { if (!s.back || s.back === 'red') store.settings.back = 'shiphead'; store.settings.backV = 1; }
    if (s.eightsTransparent && s.transparentOn === undefined) {
      store.settings.transparentOn = true;
      store.settings.transparentRank = '8';
      if (store.settings.skipRank === '8') store.settings.skipRank = '9';
    }
    delete store.settings.eightsTransparent;
  }
  const t = JSON.parse(localStorage.getItem('ms.stats') || 'null');
  if (t) store.stats = Object.assign(store.stats, t);
} catch (e) {}
if (!FELTS[store.settings.felt]) store.settings.felt = 'green';
if (!Array.isArray(store.settings.cpu) || store.settings.cpu.length < 4) store.settings.cpu = ['normal', 'normal', 'normal', 'normal'];
store.settings.cpu = store.settings.cpu.map(k => k in SKILL ? k : 'normal');
delete store.settings.jokers;
Object.assign(store.settings, Presets.normalise(store.settings));
if (!Shed.PICKABLE.includes(store.settings.stingerRank)) store.settings.stingerRank = '3';
if (!['normal', 'fast', 'off'].includes(store.settings.motion)) store.settings.motion = 'normal';
if (typeof document !== 'undefined') document.documentElement.classList.toggle('land', !!store.settings.landscape);
if (store.settings.mode !== 'online') store.settings.mode = 'cpu';
if (!Array.isArray(store.settings.saved)) store.settings.saved = [];
for (const preset of store.settings.saved) {
  if (preset && preset.opts) preset.opts = Presets.normalise(preset.opts);
}

export { BACKS, FAST, FELTS, SKILL, applyBack, applyCB, applyFelt, applySkill, label, later, ordinal, save, who };
