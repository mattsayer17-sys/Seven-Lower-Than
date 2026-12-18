// This table's rules, without stopping play (Matt, 6 Dec; once per profile).
// 1. At the deal, a small card on the felt lists every action card with its symbol, the same symbols the cards wear
//    and the This table sheet uses. House changes are added under it. Closing it (or your first move) shrinks it into
//    the ⓘ at the top right, so players know where it lives.
// 2. The first time a action card lands in a game, one short caption with its symbol shows by the pile for about
//    two seconds. It never needs a tap, never takes a tap (pointer-events: none) and shows once per rank per game.
// Neither ever sits over the player's own cards.
import Shed from '../engine.js';
import Meta from '../rules-meta.js';
import { $, esc } from './dom.js';
import { prof } from './profile.js';
import { FAST, save, store } from './state.js';
import { RSYM } from './cards.js';

let keys = null;

// force: the lesson shows the rule card on its own felt (14 Dec), so the tutorial checks are skipped
export function showTableRules(force) {
  const g = store.game;
  if (!g || !g.rules || g.meta?.lobby || !$('#modal').classList.contains('hidden') || $('#coach')) return;
  // the lesson's own card replaces a standard card left on screen behind the home sheet (14 Dec)
  if (force) hideTableRules(true);
  if ($('#trules')) return;
  if (!force && (store.tour || store.demo)) return;
  if (!force && !(g.phase === 'swap' || g.turns === 0)) return; // a fresh deal only, not a reconnect mid-game
  const profile = prof();
  if (!force && (profile?.flags.tableRulesSeen || profile?.g > 0 || g.phase !== 'swap')) return;
  const std = Meta.isStandard(g.rules);
  const title = g.rules.format==='extreme' ? 'Extreme rules' : g.rules.format==='house' || !std ? 'House rules at this table' : 'Classic rules';
  const extreme = !force && !!g.rules.ranks.Joker;
  const quick = std && !force;
  const brief = {2:'Reset, pile stays', 7:'Same or lower', 8:'Skip next', 10:'Burn, go again'};
  const highlights = {Joker:'Next play red or another Joker',3:'Stinger. Follow with a 3 or 4',4:'Invisible. Look underneath'};
  const rows = (extreme ? ['Joker','3','4'] : Shed.actionRanks(g.rules)).map(k => {
    const e = g.rules.ranks[k].effect;
    return '<li><span class="rl-sym ' + e + '">' + (RSYM[e] || '') + '</span><b>' + esc(k) + '</b> ' + esc(extreme ? highlights[k] : quick && brief[k] || Meta.effectText(g.rules, k)) + '</li>';
  });
  // the standard rules that are not a card's job are listed too: ace high, and four of a kind burning (Matt, 13 Dec)
  if (!extreme) rows.push('<li><span class="rl-sym" style="visibility:hidden"></span><b>Ace</b> is high' + (std ? ', 3 is low' : '') + '</li>');
  if (!extreme && g.rules.fourOfAKindBurns) rows.push('<li><span class="rl-sym quad">' + RSYM.quad + '</span><b>4×</b> four of a kind burns</li>');
  // house changes that are not a card's job, e.g. "Four of a kind does not burn"
  const extra = extreme ? [] : Meta.houseLines(g.rules).filter(l => ! / = /.test(l) && (!g.rules.ranks.Joker || l!==Meta.effectText(g.rules,'Joker')));
  const c = document.createElement('section');
  c.id = 'trules';
  if (!force) c.className = quick ? 'dealt quick' : 'dealt';
  c.setAttribute('role', 'region');
  c.setAttribute('aria-label', title);
  c.innerHTML = '<button class="x" id="trX" aria-label="Close">×</button><b>' + title + '</b>' +
    '<small>' + (extreme ? 'Two Jokers. Play them on anything except 3 or 7.' : quick ? 'Swap hand and face-up cards before you lock in.' : 'Each symbol on a card is what it does.') + '</small>' +
    (rows.length ? '<ul class="trl">' + rows.join('') + '</ul>' : '<p class="trnone">No action cards on this table.</p>') +
    (extra.length ? '<small class="trx">' + esc(extra.join('. ')) + '.</small>' : '') +
    '<div class="cbtns"><button class="btn sm primary" id="trOk">Got it</button><span class="trnote">Find these any time under ⓘ</span></div>';
  $('#table').appendChild(c);
  if (!force && profile) {
    profile.flags.tableRulesSeen = true;
    save();
  }
  void c.offsetWidth;
  c.classList.add('on');
  $('#trX').onclick = () => hideTableRules();
  $('#trOk').onclick = () => hideTableRules();
  keys = e => { if (e.key === 'Escape' && $('#modal').classList.contains('hidden')) hideTableRules(); };
  document.addEventListener('keydown', keys);
}

// Shrink into the ⓘ and give it a short glow, so the eye follows the card to where it lives.
export function hideTableRules(immediate = false) {
  if (immediate) document.querySelectorAll('#trules-gone').forEach(el => el.remove());
  const c = $('#trules');
  if (!c) return;
  if (keys) document.removeEventListener('keydown', keys);
  keys = null;
  if (immediate) return c.remove();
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
  const text = Meta.effectHint(g.rules, c.rank);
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
  const e = g.rules.ranks[c.rank].effect;
  h.innerHTML = (RSYM[e] ? '<span class="rl-sym ' + e + '">' + RSYM[e] + '</span>' : '') + '<span>' + esc(text) + '</span>';
  h.classList.remove('go');
  void h.offsetWidth;
  h.classList.add('go');
}
