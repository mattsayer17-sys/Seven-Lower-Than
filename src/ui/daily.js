import { challenge, shareForm } from './dailychallenge.mjs';
import { trackShare } from './feedback.js';
import { $ } from './dom.js';
import Shed from '../engine.js';
import { store } from './state.js';
import { prof } from './profile.js';

// ---------- daily deal ----------
const dayKey = () => new Date().toISOString().slice(0, 10);

const isoDay = d => d.toISOString().slice(0, 10);

function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0 & 0x7fffffff;
}

// Streak: days in a row with a counted daily, and one missed day a week forgiven (agreed 6 Dec).
// Today not played yet does not break it.
function dailyStreak(p, day = dayKey()) {
  const d = new Date(day + 'T00:00:00Z');
  if (!p.daily[isoDay(d)]) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0, i = 0, lastFree = -99;
  for (;; i++) {
    if (p.daily[isoDay(d)]) n++;
    else {
      const prev = new Date(d); prev.setUTCDate(prev.getUTCDate() - 1);
      if (n && i - lastFree >= 7 && p.daily[isoDay(prev)]) lastFree = i;
      else break;
    }
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

export function dailyStats(p) {
  const days = Object.keys(p.daily).sort();
  const wins = days.filter(k => p.daily[k].res === 'win');
  // Apply the same missed-day rule as the live streak, in one pass.
  let best = 0, run = 0, previous = null, gap = -Infinity;
  for (const key of days) {
    const n = Date.parse(key) / 86400000;
    if (n - previous === 2) {
      if (n - 1 - gap < 7) run = previous - gap;
      gap = n - 1;
    } else if (n - previous !== 1) { run = 0; gap = -Infinity; }
    best = Math.max(best, ++run);
    previous = n;
  }
  return { played: days.length, wins: wins.length, best };
}

// Daily #1 was 1 Dec 2026
// the Daily shows its date, not a number (Matt, 12 Dec): e.g. Sat 12 Dec
const dailyDate = day => new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dailyNo = day => Math.round((Date.parse(day + 'T00:00:00Z') - Date.parse('2026-12-01T00:00:00Z')) / 864e5) + 1;
const tries = () => { const p = prof(); return (p.dailyTry = p.dailyTry || {}); };
const dailyTried = day => !!tries()[day] || !!prof().daily[day];
function markDailyTry(day) { tries()[day] = 1; }

// One current deal per local profile. Never send the hidden deck to the leaderboard.
const slot = () => 'ms.dailyResume.' + store.P.cur;
export function checkpointDaily(g) {
  if (!g?.meta?.counted || g.meta.daily !== dayKey() || g.meta.owner !== store.P.cur || store.erased) return;
  try {
    localStorage.setItem(slot(), JSON.stringify({ game: g, state: g.rng.state() }));
  } catch { /* keep playing if storage is unavailable */ }
}
export function savedDaily(day) {
  if (!day || day !== dayKey() || prof().daily[day]) return null;
  try {
    const {game, state} = JSON.parse(localStorage.getItem(slot()));
    if (!Number.isInteger(state) || game.meta.owner !== store.P.cur || game.meta.daily !== day ||
        !game.meta.counted || game.online || game.players.length !== 2 ||
        !['swap','play','over'].includes(game.phase)) return null;
    game.rng = Shed.mulberry32(state);
    return game;
  } catch { return null; }
}

const dailyLine = d => (d.res === 'win' ? 'Won' : d.res === 'mouse' ? 'Shiphead' : 'Safe') + ' in ' + d.turns + ' turns' + (d.picked != null ? ', picked up ' + d.picked : '');

function shareText(day, d) {
  if (!d) return '';
  const st = dailyStreak(prof());
  const line = d.res === 'win' ? 'Won in ' + d.turns + ' turns, picked up ' + (d.picked || 0)
    : d.res === 'mouse' ? 'Shiphead with ' + d.left + ' card' + (d.left === 1 ? '' : 's') + ' left'
    : 'Safe in ' + d.turns + ' turns, picked up ' + (d.picked || 0);
  return 'Shiphead Daily Deal ' + dailyDate(day) + '\n' + line + '\n' + shareForm(prof().daily, day) + (st > 1 ? '\nStreak ' + st : '') + '\n' + challenge(day, dayKey(), d);
}

// time to the next deal (a new one every midnight UTC, the same for everyone)
function nextDealIn() {
  const ms = Date.parse(dayKey() + 'T00:00:00Z') + 864e5 - Date.now();
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? h + 'h ' + m + 'm' : m + 'm';
}

function copyText(t, btn) {
  const fb = () => {
    const sh = document.querySelector('.sheet');
    if (!sh || sh.querySelector('.copyta')) return;
    const ta = document.createElement('textarea');
    ta.readOnly = true;
    ta.value = t;
    ta.className = 'copyta';
    sh.appendChild(ta);
    ta.focus();
    ta.select();
    btn.textContent = 'Select and copy';
  };
  try {
    navigator.clipboard.writeText(t).then(() => {
      btn.textContent = 'Copied';
    }, fb);
  } catch (e) {
    fb();
  }
}

function dailyBlock(day, counted) {
  const p = prof(),
    d = p.daily[day];
  const practice = counted ? '' : 'Practice game, not counted. ';
  if (!d) return '<h3>Daily ' + dailyDate(day) + '</h3><p style="margin-bottom:8px">' + practice + 'Next deal in ' + nextDealIn() + '</p>';
  const st = dailyStreak(p);
  return '<h3>Daily ' + dailyDate(day) + '</h3><p style="margin-bottom:8px">' + practice + (counted ? '' : 'Your go today: ') + dailyLine(d) + (st > 1 ? ' · ' + st + ' day streak' : '') + '. Next deal in ' + nextDealIn() + '</p><div class="btns" style="margin:0 0 6px"><button class="btn primary" id="dShare2">Share result</button></div>';
}

// The phone's own share sheet where there is one (WhatsApp, Messages), otherwise copy to the clipboard
function shareResult(t, btn) {
  trackShare('daily');
  if (navigator.share) { navigator.share({ text: t }).catch(e => { if (!e || e.name !== 'AbortError') copyText(t, btn); }); return; }
  copyText(t, btn);
}

function wireShare(day) {
  const b = $('#dShare2');
  if (b && day) b.onclick = () => shareResult(shareText(day, prof().daily[day]), b);
}

// The Daily Deal as a tile of its own, Wordle-style: what it is in one line and one big button.
// Used on the opening card and at the top of the setup sheet (Matt, 9 Dec: "it should be its own thing").
function dailyTile(btnId) {
  const p = prof(), k = dayKey(), d = p.daily[k], used = dailyTried(k), st = dailyStreak(p);
  const sub = d ? 'Done' + (st > 1 ? ' · ' + st + ' day streak' : '') + '. Next deal in ' + nextDealIn()
    : savedDaily(k) ? 'Your place is saved on this device. Finish before the next deal.'
    : used ? 'Today\'s go is used. Next deal in ' + nextDealIn()
    : 'Same cards for the whole world. Fewest turns wins.' + (st > 1 ? ' · ' + st + ' day streak' : '');
  const btn = d ? '<button class="btn primary" id="' + btnId + '">See how you ranked</button>'
    : savedDaily(k) ? '<button class="btn primary" id="' + btnId + '">Resume Daily Deal</button>'
    : used ? '<button class="btn" id="' + btnId + '">Practise it</button>'
    : '<button class="btn primary big" id="' + btnId + '">Play today\'s deal</button>';
  return '<div class="row wdaily' + (d || used ? ' done' : '') + '"><div class="dfan sm" aria-hidden="true"><i></i><i></i><i></i></div>' +
    '<small class="dk">' + dailyDate(k) + ' · today\'s deal</small><b class="dn">Daily Deal</b><small class="ds">' + sub + '</small><div class="dbtn">' + btn + '</div></div>';
}

function topPanel() {
  return dailyTile('dPlay') + '<div class="row"><span>How to play<small>Try a guided hand or read the rules</small></span><span class="ctl"><button class="btn sm" id="tourBtn">Play</button><button class="btn sm" id="primerBtn">Read</button></span></div>' + '<div class="row"><span>Practise a rules vote<small>See how a house-rules vote works before you play friends online</small></span><span class="ctl"><button class="btn sm" id="voteBtn">Try it</button></span></div>';
}

// ---------- effects: motion that explains play ----------

export { copyText, dailyBlock, dailyDate, dailyTile, dailyNo, dailyStreak, dailyTried, dayKey, hashSeed, markDailyTry, nextDealIn, shareResult, shareText, topPanel, wireShare };
