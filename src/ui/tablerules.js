// This table's rules, without stopping play (Matt, 6 Dec).
// 1. When a game is dealt with rules that differ from the standard game, a small card on the felt lists only the
//    differences. Closing it (or your first move) shrinks it into the ⓘ at the top right, so players know where it lives.
// 2. The first time a non-standard card lands in a game, one short line shows by the pile for about two seconds.
//    It never needs a tap, never takes a tap (pointer-events: none) and shows once per card per game.
// Neither ever sits over the player's own cards.
import Meta from '../rules-meta.js';
import { $, esc } from './dom.js';
import { FAST, store } from './state.js';
import { prof } from './profile.js';

let keys = null;

export function showTableRules() {
  const g = store.game;
  if (!g || !g.rules || store.tour || store.demo || $('#coach') || $('#trules')) return;
  if (!(g.phase === 'swap' || g.turns === 0)) return; // a fresh deal only, not a reconnect mid-game
  const p = prof();
  // a first-time solo player gets the welcome card, which already shows the rules
  if (!g.online && p && !p.flags.welcomed && !p.g) return;
  const lines = Meta.houseLines(g.rules);
  if (!lines.length) return;
  const c = document.createElement('section');
  c.id = 'trules';
  c.setAttribute('role', 'region');
  c.setAttribute('aria-label', 'House rules at this table');
  c.innerHTML = '<button class="x" id="trX" aria-label="Close">×</button><b>House rules at this table</b>' +
    '<small>Changes from the standard rules:</small><ul>' + lines.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>' +
    '<div class="cbtns"><button class="btn sm primary" id="trOk">Got it</button><span class="trnote">Find these any time under ⓘ</span></div>';
  $('#table').appendChild(c);
  void c.offsetWidth;
  c.classList.add('on');
  $('#trX').onclick = () => hideTableRules();
  $('#trOk').onclick = () => hideTableRules();
  keys = e => { if (e.key === 'Escape' && $('#modal').classList.contains('hidden')) hideTableRules(); };
  document.addEventListener('keydown', keys);
}

// Shrink into the ⓘ and give it a short glow, so the eye follows the card to where it lives.
export function hideTableRules() {
  const c = $('#trules');
  if (!c) return;
  if (keys) document.removeEventListener('keydown', keys);
  keys = null;
  c.id = 'trules-gone';
  const b = $('#bRules');
  if (b && !FAST) {
    const a = c.getBoundingClientRect(), t = b.getBoundingClientRect();
    const dx = t.left + t.width / 2 - (a.left + a.width / 2), dy = t.top + t.height / 2 - (a.top + a.height / 2);
    c.style.transform = 'translate(calc(-50% + ' + dx + 'px),' + dy + 'px) scale(.06)';
    c.classList.add('fly');
    setTimeout(() => { b.classList.remove('glow'); void b.offsetWidth; b.classList.add('glow'); }, 380);
    setTimeout(() => b.classList.remove('glow'), 1900);
  }
  setTimeout(() => c.remove(), FAST ? 0 : 450);
}

// The first time a card with a non-standard job goes on, say what it does, once, by the pile.
export function ruleHint(ev) {
  const g = store.game;
  if (!g || !g.rules || store.tour || store.demo || store.settings.ruleHints === false) return;
  if (!ev || ev.type === 'pickup' || (ev.type === 'blind' && !ev.success)) return;
  const c = ev.cards && ev.cards[ev.cards.length - 1];
  if (!c) return;
  const text = Meta.nonStandardHint(g.rules, c.rank);
  if (!text) return;
  if (store.ui.hintGen !== store.gen) { store.ui.hintGen = store.gen; store.ui.hinted = {}; }
  if (store.ui.hinted[c.rank]) return;
  store.ui.hinted[c.rank] = true;
  let h = $('#rhint');
  if (!h) {
    h = document.createElement('div');
    h.id = 'rhint';
    h.setAttribute('role', 'status');
    $('#table').appendChild(h);
  }
  const ring = $('#ring');
  h.style.top = ring ? ring.offsetTop + ring.offsetHeight + 8 + 'px' : '52%';
  h.textContent = text;
  h.classList.remove('go');
  void h.offsetWidth;
  h.classList.add('go');
}
