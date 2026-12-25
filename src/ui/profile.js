import { recordDuel } from './friends.js';
import { showCrews } from './crews.js';
import { applyCollection, showCollection, newRewards } from './collection.js';
import { showHome } from './home.js';
import Shed from '../engine.js';
import Names from '../names.js';
import { $, esc } from './dom.js';
import { save, store } from './state.js';
import { SFX } from './audio.js';
import { isSting } from './flow.js';
import { dailyStreak, dailyStats } from './daily.js';
import { hideModal, showModal } from './sheets.js';
import { deleteOnline, fetchRivals, getTransport } from './online.js';
import { backupSoon, saveCardHTML, wireSaveCard } from './saveprogress.js';
import { profileHTML as adsProfileHTML, wireProfile as wireAdsProfile } from './ads.js';
import { observe, duel, formLine, advanceCup } from './cup.mjs';
import { metricsControl, wireMetrics, buttonHTML as fbButtonHTML, wireButton as wireFbButton } from './feedback.js';

// ---------- profiles, records, achievements ----------
const AVATARS = ['🐭', '🦊', '🐸', '🐙', '🦉', '🐢'];
// Drawn avatars (6 Dec design review: no emoji standing in for icons). The stored value is still the old emoji, so
// saved profiles and the server keep working; only the picture changes: the four suits, a crown and an anchor.
const AV_ART = {
  '🐭': '<path d="M12 4c-3.5 4-7 6.2-7 9.2A3.3 3.3 0 0 0 10.6 15c-.3 2-1.1 3.3-2.3 4.4h7.4c-1.2-1.1-2-2.4-2.3-4.4a3.3 3.3 0 0 0 5.6-1.8C19 10.2 15.5 8 12 4z" fill="currentColor"/>',
  '🦊': '<path d="M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.6 4.2 4.2 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="#e0675a"/>',
  '🐸': '<g fill="currentColor"><circle cx="12" cy="8" r="3.3"/><circle cx="8" cy="13.2" r="3.3"/><circle cx="16" cy="13.2" r="3.3"/><path d="M11 13h2l1.3 6.5H9.7z"/></g>',
  '🐙': '<path d="M12 3.8 18 12l-6 8.2L6 12z" fill="#e0675a"/>',
  '🦉': '<path d="M5 17h14l1.2-9-4.2 3.4L12 6l-4 5.4L3.8 8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  '🐢': '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="5.6" r="1.8"/><path d="M12 7.4v12.4M8.5 10.5h7M5.5 14.5c.6 3.2 3.3 5.3 6.5 5.3s5.9-2.1 6.5-5.3"/></g>'
};
const avHTML = a => '<svg class="avsvg" viewBox="0 0 24 24" aria-hidden="true">' + (AV_ART[a] || AV_ART['🦊']) + '</svg>';

const mkProfile = (id, name, old) => ({
  id,
  name,
  av: '🦊',
  w: old && old.w || 0,
  m: old && old.m || 0,
  g: old ? (old.w || 0) + (old.m || 0) : 0,
  h2h: {},
  ach: {},
  daily: {},
  safe: 0,
  flags: {}
});

const prof = () => store.P.list.find(p => p.id === store.P.cur);

// Derive the whole voyage from the existing profile. No balance to migrate or
// reconcile when an old backup is restored or a result is shown twice.
const ranks = [
  [0, 'Deckhand', '#97b6e9', '#4668b3'],
  [10, 'Lookout', '#75ffec', '#25a8c4'],
  [60, 'Navigator', '#ffcc9e', '#eb7758'],
  [180, 'First Mate', '#edd5ff', '#9864ff'],
  [500, 'Captain', '#fff1ab', '#d8922a'],
  [1200, 'Admiral', '#e1fcff', '#76aaff'],
  [3000, 'Sea Legend', '#ffe783', '#f960ae']
];
// Only completed Daily Deals count. Replays and restored backups cannot pay twice.
const trailCache = new WeakMap();
export function treasure(p, today = new Date().toISOString().slice(0,10)) {
  const days = Object.keys(p.daily || {});
  let state = trailCache.get(p.daily);
  if (!state || state.count !== days.length) {
    let last = -Infinity, gap = -Infinity, steps = 0, best = 0, chests = 0, xp = 0;
    for (const day of days.sort()) {
      const n = Date.parse(day+'T00:00:00Z')/86400000;
      if (!Number.isInteger(n)) continue;
      if (n-last === 2 && n-1-gap >= 7) gap = n-1;
      else if (n-last > 1) steps = 0;
      steps = steps%7+1;
      xp += [0,5,0,10,0,15,25][steps-1];
      best = Math.max(best,steps);
      if (steps === 7) chests++;
      last = n;
    }
    state = {count:days.length,steps,best,chests,xp,last,gap};
    if (p.daily && typeof p.daily === 'object') trailCache.set(p.daily,state);
  }
  const now = Date.parse(today)/86400000;
  const grace = now-state.last === 2 && now-1-state.gap >= 7;
  const steps = now===state.last || (state.steps<7 && (now-state.last===1 || grace)) ? state.steps : 0;
  return {...state,steps};
}
export function treasureSummary(p) {
  const {steps} = treasure(p);
  return steps===7 ? 'Treasure opened · New trail tomorrow' : 'Treasure trail · '+steps+'/7';
}
const secrets = [
  ['flare','Last flare','Win on a blind 10'],
  ['salvage','Deep salvage','Win after taking 20 cards at once'],
  ['blaze','Chain reaction','Burn on three consecutive plays'],
  ['storm','Storm chaser','Win ten Extreme games'],
  ['fleet','Fleet leader','Finish ahead of five different human rivals'],
  ['revenge','Tables turned','Beat a rival after five straight losses to them']
];
export function secretsHTML(p) {
  const found = p.flags?.secrets || {};
  return '<details class="fold"><summary>Secret badges · '+secrets.filter(([id])=>found[id]).length+'/'+secrets.length+
    '</summary>'+secrets.map(([id,name,why])=>found[id]?'<div class="row"><span>'+name+'<small>'+why+'</small></span></div>':'').join('')+
    '<p class="note">Try unusual finishes, big pickups and chains of burns. Four badges can be earned entirely offline.</p></details>';
}
function recordSecrets(p,g,won) {
  const flags = p.flags ||= {};
  const found = flags.secrets ||= {};
  const names = [];
  const L = g._ach || {};
  if (won && g.rules?.format === 'extreme') flags.extremeWins = (flags.extremeWins || 0)+1;
  const conditions = {flare:won && L.blindTen, salvage:won && L.salvage, blaze:L.blaze,
    storm:flags.extremeWins >= 10, revenge:L.revenge,
    fleet:Object.entries(p.h2h).filter(([key,h])=>key.startsWith('h:') && h.w>0).length>=5};
  for (const [id,name] of secrets) if (conditions[id] && !found[id]) {
    found[id]=true;
    names.push(name);
  }
  return names;
}
export function voyage(p) {
  const xp = (p.cupXP || 0) + 10 * (p.g || 0) + 10 * (p.w || 0) + 5 * Object.keys(p.daily || {}).length + treasure(p).xp;
  const level = ranks.filter(([min]) => xp >= min).length - 1;
  const chosen = p.flags?.frame;
  const frame = Number.isInteger(chosen) && chosen >= 0 && chosen <= level ? chosen : level;
  const [min, title] = ranks[level];
  const next = ranks[level + 1];
  return { xp, level, frame, title, next: next?.[1], remaining: next ? next[0] - xp : 0,
    progress: next ? Math.floor(100 * (xp - min) / (next[0] - min)) : 100 };
}

function ring(i) {
  const [, , light, dark] = ranks[i];
  return 'linear-gradient(145deg,' + light + ',' + dark + ' 55%,' + light + ')';
}

function voyageHTML(p) {
  const v = voyage(p);
  const frames = ranks.map(([min, title], i) => {
    const locked = i > v.level;
    return '<button class="chip' + (v.frame === i ? ' on' : '') + '" data-frame="' + i +
      '" aria-pressed="' + (v.frame === i) + '"' + (locked ? ' disabled' : '') +
      ' style="min-height:44px"><span aria-hidden="true" style="display:inline-block;width:18px;height:18px;border-radius:50%;margin-right:5px;background:' +
      ring(i) + ';box-shadow:inset 0 0 0 4px #ffffff29"></span>' + title +
      (locked ? ' · ' + min + ' XP' : '') + '</button>';
  }).join('');
  return '<section style="margin:12px 0;padding:12px 14px;border-radius:16px;background:linear-gradient(120deg,#203761,#101d3c)">' +
    '<div style="display:flex;justify-content:space-between"><strong>' + v.title + '</strong><b>' + v.xp + ' XP</b></div>' +
    '<div style="height:6px;margin:8px 0;background:#080f23;border-radius:6px"><div style="height:100%;border-radius:6px;width:' +
    v.progress + '%;background:' + ring(v.level) + '"></div></div><small>' +
    (v.next ? v.remaining + ' XP to ' + v.next : 'Every frame unlocked') +
    '</small><details class="fold"><summary>Profile frames · ' + (v.level + 1) + '/' + ranks.length +
    '</summary><p class="note">10 XP per counted game, 10 extra for a win and 5 extra for a Daily Deal, plus Solo Cup and treasure bonuses. Your frame surrounds your account icon on this device.</p>' +
    '<div class="chips">' + frames + '</div><button class="linkbtn" id="autoFrame" style="min-height:44px">Use highest rank automatically</button>' +
    '<div role="status" id="frameNote"></div></details></section>';
}

function wireFrames(p) {
  const options = document.querySelectorAll('[data-frame]');
  const choose = i => {
    if (i > voyage(p).level) return;
    p.flags ||= {};
    if (i === null) delete p.flags.frame;
    else p.flags.frame = i;
    save();
    backupSoon();
    updateStats();
    const { frame } = voyage(p);
    options.forEach(b => {
      const on = +b.dataset.frame === frame;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $('#frameNote').textContent = ranks[frame][1] + ' equipped' + (i === null ? ' · Automatic' : '');
  };
  options.forEach(b => b.onclick = () => choose(+b.dataset.frame));
  $('#autoFrame').onclick = () => choose(null);
}

const voyageResults = new WeakMap();
export function voyageResultHTML(game) {
  const reward = voyageResults.get(game);
  if (!reward) return '';
  const { before, after, badges, trail } = reward;
  const bonus = trail ? '<br>Treasure '+trail.steps+'/7 · '+
    (trail.steps === 7 ? (trail.chests === 1 ? 'Moonwake deck unlocked' : 'Chest opened +25 XP included') :
      trail.steps === 3 ? 'Sea Glass celebration' :
      trail.steps === 5 ? 'Wayfinder badge' : (7-trail.steps)+' to the chest') : '';
  const earned = newRewards?.(before.xp,after.xp) || [];
  return '<div style="text-align:center;color:var(--brass2);margin:8px 0;font-size:14px"><strong>+' +
    (after.xp - before.xp) + ' XP</strong> · ' +
    (after.level > before.level ? after.title + ' frame unlocked' :
      after.next ? after.remaining + ' XP to ' + after.next : after.title) + (earned.length ? '<br>'+earned.join(', ')+' unlocked in Collection' : '') + bonus +
    (badges.length ? '<br>Secret badge · '+badges.join(' · ') : '') + '</div>';
}

export const scoreName = () => {
  const name = prof()?.name;
  return name && name !== 'Player 1' ? name : 'You';
};
export const keyName = k => k.indexOf('cpu-') === 0 ? 'CPU ' + ({
  online: 'Online',
  easy: 'Easy',
  normal: 'Medium',
  hard: 'Hard'
}[k.slice(4)] || k.slice(4)) : k.slice(2);

const ACH = [{
  id: 'tour',
  n: 'Learned the ropes',
  d: 'Finish the how to play tour',
  i: '🎓'
}, {
  id: 'win1',
  n: 'First out',
  d: 'Win a game',
  i: '🏆'
}, {
  id: 'win10',
  n: 'Regular',
  d: 'Win 10 games',
  i: '🥇'
}, {
  id: 'burn',
  n: 'Burn it down',
  d: 'Burn the pile',
  i: '🔥'
}, {
  id: 'four',
  n: 'Four of a kind',
  d: 'Burn the pile with four matching cards',
  i: '🃏'
}, {
  id: 'skip',
  n: 'Not so fast',
  d: 'Make another player miss a go',
  i: '⏭️'
}, {
  id: 'dskip',
  n: 'Double skip',
  d: 'Play two skip cards at once',
  i: '⏩'
}, {
  id: 'sting',
  n: 'Sting in the tail',
  d: 'Play a stinger card',
  i: '🔒'
}, {
  id: 'bag',
  n: 'Heavy bag',
  d: 'Pick up 10 or more cards in one go',
  i: '🎒'
}, {
  id: 'hard',
  n: 'Hard mode',
  d: 'Beat a Hard CPU',
  i: '💪'
}, {
  id: 'safe5',
  n: 'Escape artist',
  d: 'Never the Shiphead 5 games running',
  i: '😅'
}, {
  id: 'daily1',
  n: 'Daily deal',
  d: 'Finish a daily deal',
  i: '📅'
}, {
  id: 'daily3',
  n: 'Three days running',
  d: 'Finish the daily deal 3 days in a row',
  i: '📆'
}, {
  id: 'clean',
  n: 'Untouchable',
  d: 'Finish a game without picking up once',
  i: '🧤'
}, {
  id: 'nosting',
  n: 'Stingproof',
  d: 'Finish a game with stingers in it without getting stung',
  i: '🛡️'
}, {
  id: 'gotyou',
  n: 'Got you',
  d: 'Sting another player with your stinger',
  i: '🦂'
}, {
  id: 'lastcard',
  n: 'Down to the wire',
  d: 'Win with your very last face-down card',
  i: '🎯'
}, {
  id: 'flawless',
  n: 'Clean sweep',
  d: 'Win before anyone else reaches their face-up cards',
  i: '🧹'
}, {
  id: 'shutout',
  n: 'Lights out',
  d: 'Win before anyone else reaches their face-down cards',
  i: '🌙'
}, {
  id: 'burn3',
  n: 'Fire brigade',
  d: 'Burn the pile three times in one game',
  i: '🚒'
}, {
  id: 'comeback',
  n: 'Comeback',
  d: 'Win after picking up 10 or more cards in one go',
  i: '🔄'
}, {
  id: 'streak3',
  n: 'Hat-trick',
  d: 'Win 3 games in a row',
  i: '🎩'
}, {
  id: 'quick',
  n: 'Speed run',
  d: 'Win a game in 40 turns or fewer',
  i: '⚡'
}, {
  id: 'full',
  n: 'Full table',
  d: 'Win a 5-player game',
  i: '👑'
}, {
  id: 'win50',
  n: 'Card shark',
  d: 'Win 50 games',
  i: '🦈'
}, {
  id: 'games25',
  n: 'Pull up a chair',
  d: 'Play 25 games',
  i: '🪑'
}, {
  id: 'daily7',
  n: 'Week of deals',
  d: 'Finish the daily deal 7 days in a row',
  i: '🗓️'
}, {
  id: 'banter',
  n: 'Banter',
  d: 'Send a reaction at the table',
  i: '💬'
}, {
  id: 'rules',
  n: 'House rules',
  d: 'Save your own set of rules',
  i: '📜'
}, {
  id: 'host',
  n: 'Host',
  d: 'Make an online table for friends',
  i: '🏠'
}, {
  id: 'collector',
  n: 'Collector',
  d: 'Unlock 20 achievements',
  i: '🏅'
}];

// What happened this game, for the end-of-game achievements. Kept on the game object so a new deal starts clean.
function gameLog() {
  const g = store.game;
  return g._ach || (g._ach = { picked: false, stung: false, burns: 0, bag: false, oppUp: false, oppDown: false, lastBlind: false, stingBy: -1 });
}

const toastQ = [];

let toastBusy = false;

function toast(a) {
  toastQ.push(a);
  if (!toastBusy) nextToast();
}

function nextToast() {
  const a = toastQ.shift();
  if (!a) {
    toastBusy = false;
    return;
  }
  toastBusy = true;
  const t = $('#toast');
  t.innerHTML = '<span>' + a.i + '</span><div><em>Achievement unlocked</em><b>' + esc(a.n) + '</b><small>' + esc(a.d) + '</small></div>';
  t.classList.add('on');
  // long enough to read and enjoy; it never blocks a tap, so play carries on underneath
  setTimeout(() => {
    t.classList.remove('on');
    setTimeout(nextToast, 300);
  }, 4500);
}

// Keep the result readable after the table is covered by the results sheet.
const finalAwards = new WeakMap();
export function finalAwardsHTML(game) {
  const awards = finalAwards.get(game);
  if (!awards) return '';
  return '<section class="finalAwards"><strong>Achievement' + (awards.length > 1 ? 's' : '') +
    ' unlocked</strong>' + awards.map(a => '<div><b>' + esc(a.i) + ' ' + esc(a.n) +
    '</b><br>' + esc(a.d) + '</div>').join('') + '</section>';
}

function unlock(id) {
  const p = prof(),
    a = ACH.find(x => x.id === id);
  if (!p || !a || p.ach[id]) return;
  p.ach[id] = Date.now();
  save();
  const game = store.game;
  if (game?.online && game.phase === 'over') {
    finalAwards.set(game, [...(finalAwards.get(game) || []), a]);
  } else toast(a);
  SFX.ach();
  if (id !== 'collector' && Object.keys(p.ach).length >= 20) unlock('collector');
}

function trackEvent(ev) {
  if (!store.game || store.game.meta && store.game.meta.tour) return;
  observe(store.game,ev);
  const L = gameLog();
  if (ev.pi === 0) {
    if (ev.burned) L.burns++;
    L.lastBlind = (ev.type === 'blind' || ev.type === 'follow') && !!ev.success;
    L.blindTen = L.lastBlind && ev.cards?.[0]?.rank === '10';
    if (ev.burned) {
      L.chain = (L.chain || 0)+1;
      if (L.chain >= 3) L.blaze = true;
    } else if (ev.cards || ev.type === 'pickup') L.chain = 0;
    if (ev.type === 'pickup' || ev.type === 'blind' && !ev.success) L.picked = true;
    if (ev.stung) L.stung = true;
  } else {
    if (ev.from === 'up') L.oppUp = true;
    if (ev.type === 'blind') { L.oppUp = true; L.oppDown = true; }
    if (ev.stung && L.stingBy === 0) unlock('gotyou');
  }
  if (ev.forced && ev.forced.pi === 0) L.picked = true;
  if (isSting(ev)) L.stingBy = ev.pi;
  if (L.burns >= 3) unlock('burn3');
  if (ev.pi === 0) {
    const last = ev.cards && ev.cards[ev.cards.length - 1],
      e = last && Shed.effect(store.game.rules, last);
    if (ev.burned) {
      unlock('burn');
      if (e !== 'burn') unlock('four');
    }
    if (ev.skipped != null) {
      unlock('skip');
      if (e === 'skip' && ev.cards.length >= 2) unlock('dskip');
    }
    if (isSting(ev)) unlock('sting');
  }
  const bag = ev.type === 'pickup' && ev.pi === 0 ? ev.count : ev.type === 'blind' && !ev.success && ev.pi === 0 ? ev.picked : ev.forced && ev.forced.pi === 0 ? ev.forced.count : 0;
  if (bag >= 20) L.salvage = true;
  if (bag >= 10) {
    unlock('bag');
    L.bag = true;
  }
}

function recordGame(g, meIdx, youMouse) {
  const p = prof();
  if (!g.meta || g.meta.tour || g.meta.lobby || (g.meta.daily && !g.meta.counted)) {
    updateStats();
    return;
  }
  if (g._rec || (g.meta.daily && p.daily[g.meta.daily])) return;
  g._rec = true;
  const code = g.meta.online && g.matchCode;
  if (code) {
    const recent = p.onlineResults || [];
    if (recent.includes(code)) return;
    p.onlineResults = [code, ...recent];
  }
  // Keep the same eligibility and deduplication rules as the profile totals.
  // Daily results already have a permanent per-day entry.
  if (!g.meta.daily) {
    (p.finishes ||= []).push([Date.now(), meIdx + 1, g.players.length, code || '', g.turns || 0]);
  }
  const before = voyage(p);
  g.cupLine = advanceCup(p,g,new Date().toISOString().slice(0,10));
  p.g++;
  if (meIdx === 0) p.w++;
  const finish = meIdx === 0 && !g.left?.length && g.finishStats;
  if (finish) {
    const highlights = p.highlights ||= { blind: 0, close: 0, sweep: 0 };
    for (const key of ['blind', 'close', 'sweep']) if (finish[key]) highlights[key]++;
  }
  if (youMouse) p.m++;
  p.safe = youMouse ? 0 : p.safe + 1;
  // Head to head: against each CPU level, and online against each person by their account, so it survives a rename.
  g.players.forEach((q, i) => {
    if (i === 0) return;
    const bot = g.meta.online && g.bots?.includes(i);
    const human = !bot && g.meta.online && g.seats && g.seats[i];
    const k = human ? 'h:' + g.seats[i] : bot ? 'cpu-online' : g.meta.keys[i - 1] || 'cpu-normal',
      h = p.h2h[k] = p.h2h[k] || {
        w: 0,
        l: 0
      };
    const ahead = g.finished.indexOf(0) < g.finished.indexOf(i);
    duel(h,g,i,ahead);
    if (ahead) h.w++;else h.l++;
    if (human) {
      if (ahead && h.secretLosses >= 5) (g._ach ||= {}).revenge = true;
      h.secretLosses = ahead ? 0 : (h.secretLosses || 0)+1;
      if (finish?.close && g.players.length === 2) h.close = (h.close || 0) + 1;
      if (finish?.sweep) h.sweep = (h.sweep || 0) + 1;
      h.n = q.name;
      h.at = Date.now();
    }
  });
  recordDuel(p, g);
  const lo = g.players[g.loser];
  if (g.meta.daily && g.meta.counted && !p.daily[g.meta.daily]) p.daily[g.meta.daily] = {
    place: meIdx + 1, players: g.players.length, at: Date.now(),
    res: meIdx === 0 ? 'win' : youMouse ? 'mouse' : 'safe',
    turns: g.turns,
    picked: g.meta.picked || 0,
    left: lo ? lo.hand.length + lo.up.length + lo.down.length : 0
  };
  voyageResults.set(g, { before, badges:recordSecrets(p,g,meIdx===0),
    trail:g.meta.daily ? treasure(p,g.meta.daily) : null, after: voyage(p) });
  p.bestWins = Math.max(p.bestWins || 0, p.ws || 0);
  p.ws = meIdx === 0 ? (p.ws || 0) + 1 : 0;
  p.bestWins = Math.max(p.bestWins, p.ws);
  const L = g._ach || {};
  const hasSting = Shed.RANK_LIST.some(k => g.rules.ranks[k].effect === 'stinger');
  if (!youMouse && !L.picked) unlock('clean');
  if (!youMouse && hasSting && !L.stung) unlock('nosting');
  if (meIdx === 0) {
    unlock('win1');
    if (p.w >= 10) unlock('win10');
    if (p.w >= 50) unlock('win50');
    if (g.meta.keys.indexOf('cpu-hard') >= 0) unlock('hard');
    if (L.lastBlind) unlock('lastcard');
    if (!L.oppDown) unlock('shutout');
    if (!L.oppUp) unlock('flawless');
    if (L.bag) unlock('comeback');
    if (p.ws >= 3) unlock('streak3');
    if (g.turns <= 40) unlock('quick');
    if (g.players.length === 5) unlock('full');
  }
  if (p.safe >= 5) unlock('safe5');
  if (p.g >= 25) unlock('games25');
  if (g.meta.daily) {
    unlock('daily1');
    if (dailyStreak(p) >= 3) unlock('daily3');
    if (dailyStreak(p) >= 7) unlock('daily7');
  }
  save();
  updateStats();
  backupSoon();
}

// One line per opponent: people first, most played first, then the CPU levels.
function h2hRows(p) {
  const ks = Object.keys(p.h2h);
  const tot = k => p.h2h[k].w + p.h2h[k].l;
  ks.sort((a, b) => (b.indexOf('h:') === 0) - (a.indexOf('h:') === 0) || tot(b) - tot(a));
  return ks.length ? ks.map(k => {
    const h = p.h2h[k],
      t = h.w + h.l,
      nm = h.n || keyName(k);
    return '<div class="row"><span>' + esc(nm) + '<small>' + t + ' game' + (t === 1 ? '' : 's') +
      (h.form ? '<br>Duels: ' + esc(formLine(h.form)) + '<br>Burns ' + esc(h.form.burns.join(' / ')) + ' · Biggest pickup ' + esc(h.form.piles.join(' / ')) : '') +
      (h.close || h.sweep ? '<br>Photo finishes ' + (h.close || 0) + ' / Clean sweeps ' + (h.sweep || 0) : '') + '</small></span><b>' + h.w + ' – ' + h.l + '</b></div>';
  }).join('') : '<div class="row"><span>No games yet<small>Your record against each opponent builds here</small></span></div>';
}

// The server's count wins for people played online; the copy on the device is only a cache for when it can't be reached.
// Returns true if anything changed.
function applyRivals(map) {
  const p = prof();
  if (!p || !map) return false;
  let changed = false;
  for (const uid of Object.keys(map)) {
    const s = map[uid], k = 'h:' + uid, h = p.h2h[k] = p.h2h[k] || { w: 0, l: 0 };
    if (s.name && h.n !== s.name) { h.n = s.name; changed = true; }
    for (const f of ['w', 'l']) if ((h[f] || 0) !== (s[f] || 0)) { h[f] = s[f] || 0; changed = true; }
  }
  if (changed) { save(); backupSoon(); }
  return changed;
}

// Bring the online records up to date from the server, then redraw whatever is showing them.
function syncRivals(uids, redraw) {
  const player = prof();
  const ids = [...new Set(uids.filter(Boolean))];
  const owner = getTransport().uid;
  const current = () => player === prof() && owner === getTransport().uid;
  // The server accepts 20 people per call. A failed batch keeps its cached scores.
  async function refresh() {
    for (let i = 0; i < ids.length && current(); i += 20) {
      const batch = ids.slice(i, i + 20);
      const before = batch.map(id => player.h2h['h:' + id]?.at);
      const scores = await fetchRivals(batch);
      if (!current()) return;
      if (!scores) continue;
      // Don't replace a newer finish with an in-flight response.
      batch.forEach((id, j) => {
        if (before[j] !== player.h2h['h:' + id]?.at) delete scores[id];
      });
      if (applyRivals(scores) && redraw) redraw();
    }
  }
  void refresh();
}

// Small print under the profile: the policies, help, and deleting everything (App Store 5.1.1(v)).
const LEGAL = '<p class="legal"><a href="https://playshiphead.com/privacy" target="_blank" rel="noopener">Privacy</a> · <a href="https://playshiphead.com/terms" target="_blank" rel="noopener">Terms</a> · <a href="https://playshiphead.com/support" target="_blank" rel="noopener">Help</a> · <button class="linkbtn" id="pDel">Delete my data</button></p>';
function wireLegal() {
  const b = $('#pDel');
  if (b) b.onclick = confirmDelete;
}
function confirmDelete() {
  const owner = getTransport().uid;
  const scope = owner ? 'Delete your current online account, backup and online results? This also removes every local profile, result and setting on this device.' :
    'Delete all profiles, results and settings on this device? To delete a saved account, sign in to it first.';
  const appleHelp = '<p>Open Settings, tap your name, then Sign in with Apple. Select Shiphead, tap Delete and confirm Stop Using.</p>';
  showModal('<h2>Delete your data?</h2><p>' + scope + '</p><p>This also removes linked Daily Deal scores, play counts and feedback. This cannot be undone. You need an internet connection.</p><div class="note err" id="dNote" role="status"></div><div class="btns"><button class="btn" id="dNo">Keep it</button><button class="btn danger" id="dYes">Delete</button></div>');
  const yes = $('#dYes'), no = $('#dNo'), note = $('#dNote');
  no.onclick = showProfile;
  async function erase(manual = false) {
    if (yes.disabled) return;
    yes.disabled = no.disabled = true;
    $('#dManual')?.remove();
    note.textContent = 'Deleting your data…';
    const result = owner === getTransport().uid && await deleteOnline(manual);
    if (result?.apple === 'retry') {
      note.textContent = 'Apple could not confirm disconnection. Your account has not been deleted. Retry or delete now and disconnect in Settings.';
      yes.textContent = 'Retry';
      yes.disabled = no.disabled = false;
      const fallback = document.createElement('button');
      fallback.id = 'dManual';
      fallback.className = 'btn danger';
      fallback.textContent = 'Delete and disconnect manually';
      yes.parentElement.after(fallback);
      fallback.onclick = () => erase(true);
      return;
    }
    if (!result?.ok) {
      note.textContent = 'Deletion could not be confirmed. Check your connection and sign in again if needed.';
      yes.disabled = no.disabled = false;
      return;
    }
    store.erased = true;
    const clear = () => {
      try {
        for (const key of Object.keys(localStorage)) if (key.startsWith('ms.')) localStorage.removeItem(key);
        return !Object.keys(localStorage).some(k => k.startsWith('ms.'));
      } catch { return false; }
    };
    let message = owner ? '<p>Your online account has been deleted.</p>' : '<p>No online account was deleted.</p>';
    if (owner && result.apple === 'revoked') message += '<p>Sign in with Apple has been disconnected.</p>';
    else if (owner && result.apple !== 'none') message += '<p>If you used Sign in with Apple, finish disconnecting Shiphead.</p>' + appleHelp;
    function finish() {
      const clean = clear();
      showModal('<h2>' + (clean ? 'Data deleted' : 'Clear local data') + '</h2>' + message +
        (clean ? '<p>Local game data removed.</p>' : '<p>Could not clear this device. Retry to finish.</p>') +
        '<div class="btns"><button class="btn primary" id="dDone">' + (clean ? 'Done' : 'Retry') + '</button></div>');
      $('#dDone').onclick = () => { if (clear()) location.reload(); else finish(); };
    }
    finish();
  }
  yes.onclick = () => erase();
}

export function showGames(back = showProfile) {
  const p = prof(), t = getTransport();
  const local = (p.finishes || []).map(([at, place, players, code, turns]) =>
    ({ at, place, players, code, turns, mode: code ? 'Online' : 'Computer' }));
  for (const [day, d] of Object.entries(p.daily)) {
    local.push({ at: d.at || Date.parse(day), day, mode: 'Daily Deal', place: d.place,
      players: d.players, turns: d.turns, result: d.res });
  }
  const rows = new Map(local.map((g, i) => [g.code || i, g]));
  showModal('<div class="phead"><h2>Game history</h2><button class="btn" id="gamesBack">Back</button></div>' +
    '<p class="note">Counted games for ' + esc(p.name) + ' and online finishes for this account. Older solo games may only appear in totals.</p>' +
    '<div id="gamesSync" role="status"></div><div id="gamesList"></div><button class="btn" id="gamesMore">Show more</button>');
  $('#gamesBack').onclick = back;
  const list = $('#gamesList'), more = $('#gamesMore'), status = $('#gamesSync');
  let limit = 20;
  function draw() {
    const sorted = [...rows.values()].sort((a,b) => b.at - a.at);
    list.innerHTML = sorted.slice(0, limit).map(g => {
      const win = g.place === 1 || g.result === 'win';
      const loss = g.place === g.players && !!g.players || g.result === 'mouse';
      const when = g.day || new Date(g.at).toLocaleString(undefined, { dateStyle:'medium', timeStyle:'short' });
      const detail = [g.players && g.place ? g.place + ' of ' + g.players : '', g.turns ? g.turns + ' turns' : '', g.code].filter(Boolean).join(' · ');
      return '<div class="gameRow"><div><b>' + g.mode + '</b><small>' + esc(when) + '</small></div><div><b>' +
        (win ? 'Won' : loss ? 'Lost' : 'Safe') + '</b><small>' + esc(detail) + '</small></div></div>';
    }).join('') || '<p>No results yet</p>';
    more.hidden = sorted.length <= limit;
  }
  more.onclick = () => { limit += 20; draw(); };
  draw();
  if (!t.uid || !t.finishes) return;
  async function sync() {
    const owner = t.uid;
    status.textContent = 'Checking online results…';
    try {
      for (let offset = 0; ; offset += 100) {
        const page = await t.finishes(offset);
        if (!list.isConnected || prof() !== p || owner !== t.uid) return;
        for (const r of page) rows.set(r.code, { ...rows.get(r.code), code:r.code, mode:'Online',
          at:Date.parse(r.finished_at), place:r.place, players:r.players });
        draw();
        if (page.length < 100) break;
      }
      status.textContent = '';
    } catch {
      status.innerHTML = 'Online results incomplete. <button class="linkbtn">Retry</button>';
      status.querySelector('button').onclick = sync;
    }
  }
  void sync();
}

function showProfile() {
  const p = prof(),
    ks = Object.keys(p.h2h);
  const daily = dailyStats(p);
  const run = '<div class="stat3" id="runStats"><div><b>' + (p.g ? Math.round(100 * p.w / p.g) + '%' : '–') +
    '</b><small>Win rate</small></div><div><b>' + (p.ws || 0) + '</b><small>Win streak</small></div><div><b>' +
    (p.bestWins || p.ws || 0) + '</b><small>Best recorded</small></div></div>';
  const wins = p.highlights || {};
  const highlights = '<h3>Winning moments</h3><div class="stat3" id="finishStats"><div><b>' + (wins.blind || 0) +
    '</b><small>Last flip</small></div><div><b>' + (wins.close || 0) + '</b><small>Photo finish</small></div><div><b>' +
    (wins.sweep || 0) + '</b><small>Clean sweep</small></div></div>' +
    '<p class="note">Won on your final blind flip, with a rival one card away, or before anyone else played a table card.</p>';
  const history = '<h3>Daily Deal</h3><div class="stat3" id="dailyStats"><div><b>' + dailyStreak(p) +
    '</b><small>Day streak</small></div><div><b>' + daily.best + '</b><small>Best streak</small></div><div><b>' +
    daily.wins + ' / ' + daily.played + '</b><small>Won / played</small></div></div>';
  const rows = '<div id="pH2h">' + h2hRows(p) + '</div>';
  const human = ks.some(k => k.indexOf('h:') === 0);
  // grouped: unlocked first, then the ones still to get (Matt, 13 Dec: all in one blue looked lost)
  const achCard = a => '<div class="ach' + (p.ach[a.id] ? ' on' : '') + '"><i>' + a.i + '</i><span><b>' + esc(a.n) + '</b><small>' + esc(a.d) + '</small></span></div>';
  const achGot = ACH.filter(a => p.ach[a.id]), achTodo = ACH.filter(a => !p.ach[a.id]);
  const ach = (achGot.length ? '<h4 class="ahd">Unlocked</h4><div class="achs">' + achGot.map(achCard).join('') + '</div>' : '') + (achTodo.length ? '<h4 class="ahd">To unlock</h4><div class="achs">' + achTodo.map(achCard).join('') + '</div>' : '');
  const profs = store.P.list.map(q => '<button class="chip pb' + (q.id === p.id ? ' on' : '') + '" data-id="' + q.id + '"><span class="chav">' + avHTML(q.av) + '</span>' + esc(q.name) + '</button>').join('');
  const names = ['Spade','Heart','Club','Diamond','Crown','Anchor'];
  const avs = AVATARS.map((a, i) => '<button class="av' + (a === p.av ? ' on' : '') + '" data-a="' + a + '" aria-label="' + names[i] + ' avatar" aria-pressed="' + (a === p.av) + '">' + avHTML(a) + '</button>').join('');
  showModal('<div class="phead"><h2>My account</h2><button class="x phx" id="pClose" aria-label="Close">×</button></div>' + '<label class="flab" for="pName">Display name</label><div class="inp"><input id="pName" maxlength="16" value="' + esc(p.name) + '"><button class="btn" id="pSave">Save name</button></div><div class="note err" id="pNote" role="status"></div>' + saveCardHTML() + '<h3 id="recordName">' + esc(p.name) + ' · My record</h3><div class="stat3"><div><b>' + p.g + '</b><small>Played</small></div><div><b>' + p.w + '</b><small>Won</small></div><div><b>' + p.m + '</b><small>Lost (last)</small></div></div><button class="btn gamesOpen" id="gamesOpen">Game history</button>' + run + history + (human ? '<h3>Lifetime rivalries</h3><p class="note">Head-to-head wins · Your score comes first. In group games, whoever finishes ahead gets the point.</p>' + rows : '') + highlights + '<h3>Players on this device</h3><div class="chips">' + profs + '</div><details class="localPlayer"><summary>Add another local player</summary><p class="note">Create and switch to a separate game record. This keeps your current name and uses the same backup account.</p><label class="flab" for="pNew">New player’s name</label><div class="inp"><input id="pNew" maxlength="16"><button class="btn" id="pAdd">Create and switch</button></div><div class="note err" id="pNewNote" role="status"></div></details>' + '<h3>Avatar</h3><div class="avs">' + avs + '</div>' + (human ? '' : '<h3>Head to head</h3>' + rows + '<p class="note" style="margin-top:8px">Play friends online and your record against each of them builds here, the same on their phone as on yours.</p>') + '<h3>Achievements ' + Object.keys(p.ach).length + '/' + ACH.length + '</h3>' + ach + adsProfileHTML() + metricsControl() + fbButtonHTML() + LEGAL);
  $('#recordName').insertAdjacentHTML('beforebegin', voyageHTML(p));
  wireFrames(p);
  $('#recordName').insertAdjacentHTML('beforebegin','<button class="btn gamesOpen" id="pCollection">Collection</button><details class="fold"><summary>More ways to play</summary><button class="btn gamesOpen" id="pCrews">Private crews</button><p class="note">Keep a weekly score with a regular group of friends.</p></details>');
  $('#pCrews').onclick=()=>showCrews(showProfile);
  $('#pCollection').onclick=()=>showCollection(showProfile);
  wireAdsProfile(showProfile);
  wireMetrics();
  wireFbButton(showModal, showProfile);
  wireLegal();
  wireSaveCard(showProfile);
  $('#gamesOpen').onclick = () => showGames();
  document.querySelectorAll('.pb').forEach(b => b.onclick = () => {
    store.P.cur = b.dataset.id;
    save();
    updateStats();
    showProfile();
  });
  document.querySelectorAll('.avs .av').forEach(b => b.onclick = () => {
    p.av = b.dataset.a;
    save();
    backupSoon();
    updateStats();
    // Keep focus, scroll position and any name still being edited.
    document.querySelectorAll('.avs .av').forEach(option => {
      option.classList.toggle('on', option === b);
      option.setAttribute('aria-pressed', String(option === b));
    });
    const icon = $('.pb.on .chav');
    if (icon) icon.innerHTML = avHTML(p.av);
  });
  const saveName = () => {
    const nc = Names.check($('#pName').value);
    if (!nc.ok) { $('#pNote').textContent = nc.error; return; }
    const renamed = p.name !== nc.name;
    p.name = nc.name;
    const t = getTransport();
    if (renamed && t.uid) {
      // Send only explicit edits. Opening an old local profile must not undo a rename.
      t.call({ op:'profile', name:p.name, avatar:p.av }).catch(() => {});
    }
    if (store.game?.online) store.game.replayName = nc.name;
    save();
    backupSoon();
    updateStats();
    return true;
  };
  const field = $('#pName'), note = $('#pNote');
  field.enterKeyHint = 'done';
  field.autocomplete = 'off';
  field.setAttribute('autocorrect', 'off');
  field.spellcheck = false;
  // Select once on entry. Subsequent taps can position the cursor.
  field.onfocus = () => requestAnimationFrame(() => {
    if (document.activeElement === field) field.select();
  });
  field.oninput = () => {
    note.classList.remove('saved');
    note.textContent = '';
  };
  function commitName() {
    if (field.value !== p.name && !saveName()) return false;
    field.value = p.name;
    $('.pb.on').lastChild.textContent = p.name;
    $('#recordName').textContent = p.name + ' · My record';
    note.classList.add('saved');
    note.textContent = 'Name saved';
    return true;
  }
  // Keep a valid edit when a player goes straight to history or sign-in.
  field.onchange = commitName;
  field.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#pSave').click(); }
  };
  $('#pSave').onclick = () => {
    if (commitName()) field.blur();
    else field.focus({preventScroll:true});
  };
  $('#pAdd').onclick = () => {
    const nc = Names.check($('#pNew').value);
    if (!nc.ok) { $('#pNewNote').textContent = nc.error || 'Enter a name'; return; }
    const v = nc.name;
    const id = 'p' + Date.now();
    store.P.list.push(mkProfile(id, v.slice(0, 16)));
    store.P.cur = id;
    save();
    updateStats();
    showProfile();
  };
  $('#pClose').onclick = () => {
    if ($('#pName').value === p.name || saveName()) {
      if (store.game?.meta?.lobby || store.game?.phase === 'over') showHome(); else hideModal();
    }
  };
  const people = ks.filter(k => k.indexOf('h:') === 0).map(k => k.slice(2));
  if (people.length) syncRivals(people, () => { const el = $('#pH2h'); if (el) el.innerHTML = h2hRows(prof()); });
}

// ---------- daily deal ----------

function updateStats() {
  applyCollection?.();
  const p = prof();
  // drawn icons, not emoji, in the app's own chrome (6 Dec design review): wins and last places
  const ic = d => '<svg class="sic" viewBox="0 0 16 16" aria-hidden="true">' + d + '</svg>';
  const win = ic('<path d="M4 2.5h8v3a4 4 0 0 1-8 0zM6 12.5h4M8 9.5v3M4 4H2.5a1.8 1.8 0 0 0 1.9 2.4M12 4h1.5a1.8 1.8 0 0 1-1.9 2.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>');
  const last = ic('<path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>');
  $('#stats').innerHTML = esc(p.name) + ' <span class="st" title="Games won">' + win + p.w + '</span> <span class="st" title="Times last">' + last + p.m + '</span>';
  $('#stats').setAttribute('aria-label', p.name + ', ' + p.w + ' wins, ' + p.m + ' times last');
  // a plain person icon, top right, so Profile reads as Profile (Matt, 7 Dec: the avatar there looked like a random heart)
  const v = voyage(p);
  $('#bProf').style.background = 'radial-gradient(circle,#182b5a 57%,transparent 59%),' + ring(v.frame);
  $('#bProf').innerHTML = '<svg class="avsvg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.5" r="3.8" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4.8 20c.6-3.9 3.6-6.2 7.2-6.2s6.6 2.3 7.2 6.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
}

export function loadProfiles() {
(function () {
  try {
    const j = JSON.parse(localStorage.getItem('ms.profiles') || 'null');
    if (j && Array.isArray(j.list) && j.list.length) store.P = j;
  } catch (e) {}
  if (!store.P.list.length) store.P = {
    cur: 'p1',
    list: [mkProfile('p1', 'Player 1', store.stats)]
  };
  if (!store.P.list.some(p => p.id === store.P.cur)) store.P.cur = store.P.list[0].id;
})();
}


// for screenshots and the test driver: show an unlock pop-up without unlocking anything
const toastTest = id => toast(ACH.find(x => x.id === id) || ACH[0]);

// The running tally against the people at this table, for the game-over sheet: "You 7 – 4 Tali".
function rivalryHTML(g) {
  const p = prof();
  if (!p || !g.meta || !g.meta.online || !g.seats) return '';
  const lines = g.seats.slice(1).map((uid, j) => {
    if (g.bots?.includes(j + 1)) return '';
    const h = p.h2h['h:' + uid];
    if (!h) return '';
    return '<div class="rival"><small>Head-to-head wins</small><span>' + esc(scoreName()) + ' <b>' +
      h.w + ' – ' + h.l + '</b> ' + esc(h.n || g.players[j + 1].name) + '</span></div>';
  }).join('');
  return lines ? '<div class="rivals" id="rivals">' + lines + '</div>' : '';
}

export { AVATARS, avHTML, prof, recordGame, rivalryHTML, syncRivals, showProfile, toastTest, trackEvent, unlock, updateStats };
