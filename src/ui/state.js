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

const BACKS = {
  shiphead: ['#13224a', '#13224a'],
  red: ['#b5252d', '#8a1820'],
  blue: ['#1f4f9e', '#143570'],
  midnight: ['#22222b', '#101015']
};

// the house back (brand, 6 Dec): navy, fine brass lattice, double brass frame, the two-tone SH monogram
const SHIP_BACK = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140'><defs><pattern id='d' width='5' height='5' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0H5M0 0V5' stroke='#e3c58e' stroke-width='.35' opacity='.14'/></pattern><radialGradient id='r' cx='50%' cy='45%' r='65%'><stop offset='0' stop-color='#1a2d63'/><stop offset='1' stop-color='#13224a'/></radialGradient></defs><rect width='100' height='140' rx='9' fill='#fff'/><rect x='5' y='5' width='90' height='130' rx='6' fill='url(#r)'/><rect x='5' y='5' width='90' height='130' rx='6' fill='url(#d)'/><rect x='9.5' y='9.5' width='81' height='121' rx='3.5' fill='none' stroke='#c9a56a' stroke-width='1.1'/><rect x='12' y='12' width='76' height='116' rx='2.2' fill='none' stroke='#c9a56a' stroke-width='.4' opacity='.7'/><g fill='none' stroke='#d6b57a'><ellipse cx='50' cy='70' rx='32' ry='40' stroke-width='1.2'/><ellipse cx='50' cy='70' rx='29.5' ry='37.5' stroke-width='.65' stroke-dasharray='1.3 2'/><path d='M16 35V16H35Q21 21 16 35ZM84 35V16H65Q79 21 84 35ZM16 105V124H35Q21 119 16 105ZM84 105V124H65Q79 119 84 105Z'/></g><path fill='#e4c58e' d='M50 16L55 22L50 28L45 22ZM50 112L55 118L50 124L45 118ZM50 37L54 45L50 50L46 45ZM50 90L54 95L50 103L46 95Z'/><g transform='translate(29.58 81.50) scale(0.3161)'><path fill='#e3c58e' d='M32.37 0.98Q23.24 0.98 16.46-1.78Q9.67-4.54 5.88-10.13Q2.10-15.72 2-24.22L18.80-24.22Q19.04-20.75 20.73-18.38Q22.41-16.02 25.32-14.79Q28.22-13.57 32.13-13.57Q35.69-13.57 38.21-14.55Q40.72-15.53 42.09-17.24Q43.46-18.95 43.46-21.19Q43.46-23.24 42.19-24.68Q40.92-26.12 38.35-27.22Q35.79-28.32 31.79-29.20L24.12-30.96Q14.75-33.11 9.33-37.96Q3.91-42.82 3.91-51.17Q3.91-57.91 7.57-62.99Q11.23-68.07 17.65-70.90Q24.07-73.73 32.37-73.73Q40.82-73.73 47.07-70.87Q53.32-68.02 56.74-62.87Q60.16-57.71 60.25-50.93L43.36-50.93Q43.07-54.83 40.26-57.01Q37.45-59.18 32.32-59.18Q28.91-59.18 26.64-58.30Q24.37-57.42 23.22-55.86Q22.07-54.30 22.07-52.34Q22.07-50.20 23.34-48.68Q24.61-47.17 27.03-46.14Q29.44-45.12 32.71-44.38L38.92-42.97Q44.29-41.80 48.44-39.84Q52.59-37.89 55.44-35.21Q58.30-32.52 59.77-29Q61.23-25.49 61.23-21.14Q61.23-14.21 57.79-9.25Q54.35-4.30 47.90-1.66Q41.46 0.98 32.37 0.98'/><path fill='#f3ecdc' d='M78.86 0L61.33 0L61.33-72.75L78.86-72.75L78.86-43.55L107.57-43.55L107.57-72.75L125.10-72.75L125.10 0L107.57 0L107.57-29.25L78.86-29.25'/></g></svg>";
function backURI(k) {
  if (k === 'shiphead' || !BACKS[k]) return 'url("data:image/svg+xml,' + encodeURIComponent(SHIP_BACK) + '")';
  const c = BACKS[k];
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140'><defs><pattern id='d' width='9' height='9' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0H9M0 0V9' stroke='#fff' stroke-width='.7' opacity='.4'/></pattern></defs><rect width='100' height='140' rx='9' fill='#fff'/><rect x='6' y='6' width='88' height='128' rx='5' fill='" + c[0] + "'/><rect x='6' y='6' width='88' height='128' rx='5' fill='url(#d)'/><rect x='11' y='11' width='78' height='118' rx='3' fill='none' stroke='#fff' stroke-width='1.4'/><ellipse cx='50' cy='70' rx='21' ry='29' fill='" + c[1] + "' stroke='#fff' stroke-width='1.6'/><ellipse cx='50' cy='70' rx='13' ry='20' fill='none' stroke='#fff' stroke-width='1' opacity='.8'/><path d='M50 55l7 15-7 15-7-15z' fill='#fff' opacity='.9'/></svg>";
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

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
