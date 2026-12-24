import { showCrews } from './crews.js';
import { outcome, lossDetail } from './outcome.js';
// The Daily as its own game (Matt, 9 Dec: "think Wordle"). The intro (what it is, the locked rules, one go counts),
// the in-game Daily bar, the Wordle-style result with today's leaderboard, and the header button with a dot when
// today's deal is still waiting. Results go to the server board (shed_daily) once, for the counted go only.
import CFG from '../online-config.js';
import Names from '../names.js';
import { $, esc } from './dom.js';
import { backupSoon } from './saveprogress.js';
import { prof, showProfile } from './profile.js';
import { save, store } from './state.js';
import { anonId, offlineReview, sendRecord } from './feedback.js';
import { savedDaily, dailyDate, dailyStreak, dailyTried, dayKey, nextDealIn, shareResult } from './daily.js';
import { newGame } from './flow.js';
import { hideModal, showModal } from './sheets.js';
import { RSYM } from './cards.js';
import { challenge, recentForm, soloTarget, shareForm } from './dailychallenge.mjs';

// the third value is the card's symbol (the same one the cards wear), so the rules and the cards match (Matt, 12 Dec)
const RULES = [['2', 'resets play. The pile stays', 'reset'], ['7', 'next card must be 7 or lower', 'lower'], ['8', 'skips your opponent. Go again', 'skip'], ['10', 'burns the pile. Go again', 'burn'], ['4×', 'four of a kind burns', 'quad'], ['Ace', 'is high, 3 is low', null]];
const dry = () => offlineReview();

// a name for the board: the profile's name if it is a real one, else a friendly made-up name that stays the same
function boardName() {
  const p = prof(), n = p && p.name;
  if (n && !/^(you|player\s*\d*)$/i.test(n.trim())) { const c = Names.check(n); if (c.ok) return c.name; }
  let h = 0; const a = anonId(); for (let i = 0; i < a.length; i++) h = (h * 31 + a.charCodeAt(i)) >>> 0;
  let s = h || 1; const rnd = () => { s = (s * 1103515245 + 12345) >>> 0; return (s >>> 8) / 16777216; };
  return Names.suggest(rnd);
}

// A per-profile board ID travels with the saved record. Keep analytics device-only.
// Legacy scores from this device are looked up with the original identifier.
const uploads = new Map();
function boardId(p, day) {
  return p.daily[day]?.boardId || anonId();
}
export function submitDaily(day, rec) {
  if (!rec || !CFG.url) return;
  const p = prof();
  p.boardId ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
  rec.boardId = p.boardId;
  rec.pending = true;
  rec.boardName = boardName();
  save();
  backupSoon();
  return postDaily(day, rec);
}
function postDaily(day, rec) {
  if (!rec?.pending || !rec.boardId) return;
  const key = day + rec.boardId;
  if (uploads.has(key)) return uploads.get(key);
  const row = { day, anon: rec.boardId, name: rec === prof().daily[day] ? boardName() : rec.boardName, res: rec.res, turns: Math.max(1, rec.turns | 0), picked: rec.picked | 0, left_cards: Math.min(60, rec.left | 0) };
  if (window.__dailyLog) window.__dailyLog.push(row);
  const request = (async () => {
    if (!dry()) {
      const response = await sendRecord('shed_daily', row);
      // A retry after a lost reply can only conflict with this day's original score.
      if (!response.ok && !(response.status === 409 && (await response.json()).code === '23505')) return false;
    }
    delete rec.pending;
    delete rec.boardName;
    save();
    backupSoon();
    return true;
  })().catch(() => false).finally(() => uploads.delete(key));
  uploads.set(key, request);
  return request;
}
export function retryDaily() {
  const day = dayKey();
  const yesterday = new Date(Date.parse(day) - 86400000).toISOString().slice(0,10);
  for (const p of store.P.list) {
    for (const k of [day, yesterday]) {
      if (!p.daily[k]?.pending) continue;
      if (p === prof() && $('#dRank') && document.querySelector('#modal:not(.hidden) #dRank')?.dataset.day === k) fillBoard(k);
      else postDaily(k, p.daily[k]);
    }
  }
}
export async function fetchBoard(day) {
  const p = prof();
  await postDaily(day, p.daily[day]);
  if (dry()) return window.__fakeBoard || null;
  try {
    const r = await fetch(CFG.url + '/rest/v1/rpc/shed_daily_board', { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_day: day, p_anon: boardId(p, day) }) });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// ---------- the intro: what the Daily is, before the deal ----------
export function showDailyIntro(showModal, hideModal, start) {
  const k = dayKey(), p = prof(), rec = p.daily[k], used = dailyTried(k), st = dailyStreak(p);
  if (rec) return showDailyResult(showModal, hideModal, start, k, true);
  const resume = savedDaily(k);
  const fan = '<div class="dfan" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>';
  showModal('<div class="dintro"><button class="x" id="dX" aria-label="Close">×</button>' + fan + '<p class="dkick">Today\'s deal · ' + dailyDate(k) + '</p><h2 class="dtitle">Daily Deal</h2>' +
    '<p class="dlede">Same cards for everyone. Beat the computer in <b>as few turns as possible</b>. Only your first deal counts.</p>' +
    '<div class="dfacts"><div><b>' + (st || 0) + '</b><small>day streak</small></div><div><b>' + nextDealIn() + '</b><small>next deal</small></div></div>' +
    (used && !resume ? '' : '<p class="dnote"><b>Solo target</b> &middot; ' + soloTarget(p.daily, k).goal + '</p>') +
    '<h3 class="dlock">Same rules for everyone</h3>' +
    // a grid, no lines: each card on the left going down, what it does on the right (Matt, 12 Dec)
    '<div class="drules" role="table" aria-label="Today\'s action cards">' +
    RULES.map(r => '<span class="dc" role="cell" aria-hidden="true">' + r[0] + '</span><span class="dr" role="cell">' + r[1] + '</span>' + (r[2] && RSYM[r[2]] ? '<i class="dsym ' + r[2] + '" role="cell" aria-hidden="true">' + RSYM[r[2]] + '</i>' : '<span role="cell"></span>')).join('') + '</div>' +
    (resume ? '<p class="dnote">Your place is saved. Finish before the next deal for it to count.</p>' : used ? '<p class="dnote">You\'ve already used today\'s go, so this one is practice.</p>' : '') +
    '<div class="btns"><button class="btn" id="dBack">Not now</button><button class="btn primary big" id="dDeal">' + (resume ? 'Resume Daily Deal' : used ? 'Practise (does not count)' : 'Play today\'s deal') + '</button></div></div>');
  $('#dBack').onclick = hideModal;
  $('#dX').onclick = hideModal;
  $('#dDeal').onclick = () => { if (k !== dayKey()) return openDaily(); hideModal(); if (!resume) curtain(k, used); start(); };
}

// a short title card as the deal starts. It is only a picture over the felt (no taps are caught), gone in 1.4 s
function curtain(k, practice) {
  const old = $('#dcurtain'); if (old) old.remove();
  const c = document.createElement('div');
  c.id = 'dcurtain';
  c.setAttribute('aria-hidden', 'true');
  c.innerHTML = '<div><small>' + (practice ? 'Practice' : 'Today\'s deal') + ' · ' + dailyDate(k) + '</small><b>Daily Deal</b><span>Fewest turns wins</span></div>';
  (document.getElementById('table') || document.body).appendChild(c);
  setTimeout(() => c.remove(), store.settings && store.settings.motion === 'off' ? 600 : 1400);
}

// ---------- the in-game bar ----------
export function dailyBar(g) {
  let b = $('#dailyBar');
  const on = g && g.meta && g.meta.daily && g.phase !== 'over';
  if (!on) { if (b) b.classList.add('hidden'); return; }
  // a strip of its own above the table, not a float over it (it covered names and table controls, 11 Dec)
  if (!b) { b = document.createElement('div'); b.id = 'dailyBar'; const t = document.getElementById('table'); if (t) t.before(b); else document.body.appendChild(b); }
  b.classList.remove('hidden');
  b.innerHTML = '<b>Daily Deal ' + dailyDate(g.meta.daily) + '</b><span>' + (g.meta.counted ? 'Turn ' + (g.turns + 1) : 'Practice') + '</span>';
}

// ---------- the result: Wordle-style ----------
const resLine = d => d.res === 'win' ? 'Won in ' + d.turns + ' turns' : d.res === 'mouse' ? 'I lost with ' + d.left + ' card' + (d.left === 1 ? '' : 's') + ' left' : 'Safe in ' + d.turns + ' turns';
const resIcon = d => d.res === 'win' ? '🏆' : d.res === 'mouse' ? '🌊' : '😅';

export function resultHTML(day, counted) {
  const p = prof(), d = p.daily[day], st = dailyStreak(p);
  if (!d) return '<div class="dres"><p class="dkick">Daily Deal ' + dailyDate(day) + ' · practice</p><p>Practice games don\'t count. Your go today stays on the board. Next deal in ' + nextDealIn() + '.</p></div>';
  return '<div class="dres" id="dRes"><p class="dkick">Daily Deal ' + dailyDate(day) + (counted ? '' : ' · your go today') + '</p>' +
    (counted ? outcome(d.res, d.stalemate ? 'Recorded under the previous rules.' : d.res === 'mouse' ? lossDetail(d.left) : d.res === 'win' ? 'You were first out.' : 'You finished before the last player.') : '<p>' + esc(resLine(d)) + '</p>') +
    '<div class="dfacts"><div><b>' + d.turns + '</b><small>turns</small></div><div><b>' + (d.picked || 0) + '</b><small>picked up</small></div><div><b>' + st + '</b><small>day streak</small></div></div>' +
    '<p class="drank" id="dRank">Checking how everyone else did…</p><div class="dhist" id="dHist"></div><ol class="dtop" id="dTop"></ol><button type="button" class="btn sm" id="dailyFriends">Friends leaderboard</button> <button type="button" class="lnk" id="dailyEditName">Edit display name</button>' +
    soloRecap(p.daily, day, counted) + formStrip(p.daily, day) +
    '<p class="dnext">Next deal in ' + nextDealIn() + '</p>' +
    '<div class="btns" style="margin:4px 0 6px"><button class="btn primary big" id="dShare2">' + (day !== dayKey() ? 'Share result' : counted ? 'Challenge a friend' : 'Share counted result') + '</button></div></div>';
}

function soloRecap(daily, day, counted) {
  const t = soloTarget(daily, day);
  const history = t.dates.slice(0, 14);
  const g = store.game;
  const practice = !counted && g?.meta?.daily === day && g.phase === 'over'
    ? '<p>Practice &middot; ' + Number(g.turns) + ' turns &middot; ' + Number(g.meta.picked || 0) + ' picked up</p>' : '';
  const detail = t.record && !t.best ? 'You set the pace for tomorrow' : t.record && t.best ? 'Previous best ' + t.best + ' turns' : t.goal;
  return practice + '<p class="dnote"><b>' + t.headline + '</b> &middot; ' + detail + '</p>' +
    (history.length ? '<details class="fold"><summary>Daily history' +
      (t.best ? ' &middot; Best win in ' + (t.record ? Number(daily[day].turns) : t.best) + ' turns' : '') +
      '</summary>' + (t.target ? '<small>Your target uses the median of up to five previous wins, rounded up.</small>' : '') +
      history.map(k => '<div class="row"><span>' + esc(dailyDate(k)) + '</span><small>' +
        esc(resLine(daily[k])) + '</small></div>').join('') + '</details>' : '');
}

function formStrip(daily, day) {
  const form = recentForm(daily, day);
  const wins = form.filter(d => d.result === 'W').length;
  const words = { W: 'Won', L: 'Lost', S: 'Safe', '': 'No result' };
  return '<div style="margin:10px auto 0;max-width:330px"><small>Last 7 days · ' + wins +
    (wins === 1 ? ' win' : ' wins') + '</small><div style="display:flex;gap:4px;margin-top:5px">' +
    form.map(({ label, result }) => '<span aria-label="' + label + ' ' + words[result] +
      '" style="flex:1;border-radius:8px;padding:4px 0;background:' +
      (result === 'W' ? '#ffdf84;color:#202017' : '#8882') + '"><small>' +
      label + '</small><br><b>' + (result || '·') + '</b></span>').join('') + '</div></div>';
}

let lastBoard = null;
export async function fillBoard(day) {
  const rank = $('#dRank'), p = prof();
  if (!rank) return;
  rank.dataset.day = day;
  lastBoard = null;
  const b = await fetchBoard(day);
  if (!rank.isConnected || rank !== $('#dRank') || p !== prof()) return;
  if (!b || p.daily[day]?.pending || !b.players) {
    rank.textContent = dry() ? 'Preview score saved on this device only.' :
      (p.daily[day]?.pending ? 'Result saved on this phone. Upload pending.' : 'Leaderboard unavailable. Your result is saved.');
    if (!dry()) {
      const button = document.createElement('button');
      button.className = 'lnk';
      button.textContent = 'Retry';
      button.onclick = () => { button.disabled = true; fillBoard(day); };
      rank.append(button);
    }
    return;
  }
  lastBoard = { ...b, day, profile: p.id };
  if (b.players === 1 && b.rank === 1) {
    rank.textContent = 'First score today. Challenge a friend to beat it.';
    return;
  }
  if (b.players < 10) {
    rank.textContent = b.rank ? 'Your rank today: ' + b.rank + ' of ' + b.players :
      b.players + (b.players === 1 ? ' player' : ' players') + ' today';
    return fillTop(b);
  }
  rank.innerHTML = b.better != null ? 'Better than <b>' + b.better + '%</b> of ' + b.players + ' player' + (b.players === 1 ? '' : 's') + ' today' + (b.rank ? ' · #' + b.rank : '') : b.players + ' player' + (b.players === 1 ? '' : 's') + ' so far today';
  const hist = (b.hist || []), max = Math.max(1, ...hist.map(h => h.n)), d = prof().daily[day];
  const mine = d && d.res === 'win' ? Math.min(11, Math.floor(d.turns / 20) + 1) : -1;
  const h = $('#dHist');
  if (h && hist.length) h.innerHTML = '<small>Turns to win, everyone today</small><div class="bars">' + Array.from({ length: 11 }, (_, i) => { const x = hist.find(q => q.b === i + 1); const n = x ? x.n : 0; return '<i class="' + (i + 1 === mine ? 'me' : '') + '" style="height:' + Math.max(4, Math.round(44 * n / max)) + 'px" title="' + (i * 20) + '–' + (i * 20 + 19) + ' turns: ' + n + '"></i>'; }).join('') + '</div><div class="axis"><span>0</span><span>100</span><span>200+</span></div>';
  fillTop(b);
}

function fillTop(b) {
  const t = $('#dTop');
  if (t && b.top && b.top.length) t.innerHTML = '<li class="hd">Today\'s top ' + b.top.length + '</li>' + b.top.map(r => '<li class="' + (r.me ? 'me' : '') + '"><span>' + r.rank + '</span><b>' + esc(r.me ? boardName() : r.name) + (r.me ? ' (you)' : '') + '</b><em>' + (r.res === 'win' ? r.turns + ' turns' : r.res === 'mouse' ? 'Shiphead' : 'safe') + '</em></li>').join('');
}

export function shareTextFor(day) {
  const d = prof().daily[day];
  if (!d) return '';
  const st = dailyStreak(prof());
  const better = day === dayKey() && lastBoard?.day === day && lastBoard.profile === prof().id && lastBoard.better != null && lastBoard.players >= 10 ? '\nBetter than ' + lastBoard.better + '% of players today' : '';
  return 'Shiphead Daily Deal ' + dailyDate(day) + ' ' + resIcon(d) + '\n' + resLine(d) + better + '\n' + shareForm(prof().daily, day) + (st > 1 ? '\n🔥 ' + st + ' day streak' : '') + '\n' + challenge(day, dayKey(), d);
}

export function wireResult(day) {
  const friends = $('#dailyFriends');
  if (friends) friends.onclick = () => {
    const modal = $('#modal'), sheet = modal.firstElementChild, click = modal.onclick, change = modal.onchange;
    showCrews(() => {
      modal.replaceChildren(sheet);
      modal.onclick = click;
      modal.onchange = change;
      friends.focus({ preventScroll:true });
      fillBoard(day);
    }, true);
  };
  const edit = $('#dailyEditName');
  if (edit) edit.onclick = () => {
    showProfile();
    $('#pName').focus();
    $('#pName').select();
  };
  const b = $('#dShare2');
  if (b) b.onclick = () => shareResult(shareTextFor(day), b);
  fillBoard(day);
}

// opened from the header or the opening card after today's go: the result on its own sheet
export function showDailyResult(showModal, hideModal, start, day) {
  showModal(resultHTML(day, true) + '<div class="btns"><button class="btn" id="dClose">Close</button><button class="btn" id="dPractise">Practise today\'s deal</button></div>');
  $('#dClose').onclick = hideModal;
  $('#dPractise').onclick = () => { if (day !== dayKey()) return openDaily(); hideModal(); curtain(day, true); start(); };
  wireResult(day);
}

// the header button: a dot until today's go is played
export function headerDot() {
  const b = $('#bDaily'); if (!b) return;
  b.classList.toggle('due', !dailyTried(dayKey()));
}

// one way in, from anywhere (header, opening card, setup): the intro, or today's result if already played
export function openDaily(back) {
  // the Daily is its own game (Tally, 11 Dec): clear the opening card and any house-rule card, so no editable rules sit under the intro
  ['#coach', '#trules', '#trules-gone', '#rhint'].forEach(s => { const e = document.querySelector(s); if (e) e.remove(); });
  showDailyIntro(showModal, hideModal, () => newGame({ daily: dayKey() }));
  if (typeof back === 'function') {
    document.querySelectorAll('#dX,#dBack,#dClose').forEach(button => { button.onclick = back; });
  }
}

// First open of each day: the Daily is offered once, with an X. Pressing X (or anything else) shows it no more today.
// After that it stays in the header and on the home card, so it never gets in the way of a normal game.
export function maybeDailyPrompt() {
  const p = prof();
  // Never pushed at launch (Matt, 13 Dec; Apple and NN/g: first launch is for playing, not promotion). It lives in the header
  // and the first-open strip, and its rules open only when a player taps it. Tests can still force it with __MS_DAILYPOP.
  if (!p || !window.__MS_DAILYPOP) return false;
  const k = dayKey();
  if (p.dailyPromptDay === k || dailyTried(k)) return false;
  // never over a game that is under way
  if (store.game && store.game.turns > 0 && store.game.phase !== 'over' && !store.game.meta?.daily) return false;
  if (store.tour || store.demo || store.ui.busy || !$('#modal').classList.contains('hidden')) return false;
  p.dailyPromptDay = k;
  save();
  showDailyIntro(showModal, hideModal, () => newGame({ daily: k }));
  return true;
}
