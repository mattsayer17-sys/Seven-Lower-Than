// Deal summary and first-use pile hints share the symbols printed on the cards.
import Shed from '../engine.js';
import Meta from '../rules-meta.js';
import { $, esc } from './dom.js';
import { prof } from './profile.js';
import { FAST, save, store } from './state.js';
import { RSYM } from './cards.js';

let keys = null;

const short = {
  reset:'Reset, pile stays', lower:'Same or lower', skip:'Skip next', burn:'Burn, go again',
  transparent:'Invisible', stinger:'Stinger', reverse:'Reverse', again:'Go again',
  pickup:'Next takes pile', redNext:'Red next', blackNext:'Black next', joker:'Include red or Joker'
};

export function startReminder() {
  const g = store.game;
  if (!g || g.phase !== 'swap' || g.players[0].ready || g.meta?.lobby || g.meta?.tour || store.demo) return;
  const r = g.rules;
  const kind = r.ranks.Joker ? 'extreme' : r.format === 'house' || !Meta.isStandard(r) ? 'house' : 'standard';
  const title = {standard:'Standard rules', extreme:'Extreme rules', house:'House rules'}[kind];
  // Exclude seat count, difficulty and preset names. Match the active cards.
  const key = [kind,+r.blindFollow,+r.fourOfAKindBurns,r.handSize,...Shed.RANK_LIST.map(k =>
    r.ranks[k].power + (r.ranks[k].effect || ''))].join('|');
  const brief = prof()?.flags?.rulePlays?.[key] >= 2;
  store.ui.reminder = {kind,title,key,brief};
  if (!brief) return;
  const chip = document.createElement('div');
  chip.id = 'dealLabel';
  chip.className = 'ruleColour ' + kind;
  chip.setAttribute('role','status');
  chip.textContent = title;
  $('#table').appendChild(chip);
  setTimeout(() => chip.remove(), 2300);
}

// Count one committed deal. Viewing the summary or cancelling setup never counts.
export function countRules(ui = store.ui) {
  const data = ui.reminder, p = prof();
  if (!p || !data || data.counted || data.brief || ui !== store.ui) return;
  data.counted = true;
  p.flags ||= {};
  const counts = p.flags.rulePlays ||= {};
  counts[data.key] = Math.min(2,(counts[data.key] || 0) + 1);
  save();
}

export function showTableRules() {
  const data = store.ui.reminder, r = store.game.rules;
  if (!data || data.brief || data.counted || $('#trules') || !$('#modal').classList.contains('hidden')) return;
  const {kind,title} = data;
  const normal = Shed.makeRuleset();
  const rows = [];
  const add = (k,e,text) => rows.push('<li><span class="rl-sym ' + e + '" aria-hidden="true">' +
    (RSYM[e] || '') + '</span><b>' + esc(k) + '</b><span>' + esc(text) + '</span></li>');
  for (const k of [...Shed.RANK_LIST,'Joker']) {
    const card = r.ranks[k];
    if (!card) continue;
    const e = card.effect;
    const power = normal.ranks[k] && card.power !== normal.ranks[k].power ? 'Value ' + card.power : '';
    if (e || power) add(k,e || 'plain',[short[e],power].filter(Boolean).join(' · '));
  }
  if (r.fourOfAKindBurns) add('4×','quad','Same rank burns');
  const effects = Shed.actionRanks(r).map(k => r.ranks[k].effect);
  const notes = [];
  if (effects.includes('transparent')) notes.push('Invisible? Use the card underneath.');
  if (effects.includes('stinger')) notes.push('Match a Stinger' + (effects.includes('transparent') ? ' or play invisible' : '') + '.');
  if (r.ranks.Joker) notes.push('No Joker on 3 or 7. Matching black cards can join a red card after a Joker.');
  if (!r.fourOfAKindBurns) notes.push('Four of a kind stays in play.');
  notes.push(r.blindFollow ? 'Try a blind match before the next play. Keep only the missed card.' : 'One blind flip per turn.');
  const c = document.createElement('section');
  c.id = 'trules';
  c.className = 'dealt' + (rows.length > 8 ? ' dense' : '');
  c.setAttribute('role','region');
  c.setAttribute('aria-label',title);
  c.innerHTML = '<button class="x" id="trX" aria-label="Close rules">×</button>' +
    '<strong class="ruleColour ' + kind + '">' + title + '</strong>' +
    '<small>' + (kind==='standard' ? 'Classic · ' : '') + 'Hand → face up → face down</small>' +
    '<ul class="trl">' + rows.join('') + '</ul><p>' + esc(notes.join(' ')) + '</p>' +
    '<div class="cbtns"><button class="btn sm primary" id="trOk">Got it</button><span class="trnote">Full rules under ⓘ</span></div>';
  $('#table').appendChild(c);
  void c.offsetWidth;
  c.classList.add('on');
  $('#trX').onclick = $('#trOk').onclick = () => hideTableRules();
  keys = e => { if (e.key === 'Escape' && $('#modal').classList.contains('hidden')) hideTableRules(); };
  document.addEventListener('keydown', keys);
}

// Shrink into the ⓘ and give it a short glow, so the eye follows the card to where it lives.
export function hideTableRules(immediate = false) {
  if (immediate) document.querySelectorAll('#trules-gone').forEach(el => el.remove());
  $('#dealLabel')?.remove();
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
    $('#actions').appendChild(h);
  }
  const e = g.rules.ranks[c.rank].effect;
  h.innerHTML = (RSYM[e] ? '<span class="rl-sym ' + e + '">' + RSYM[e] + '</span>' : '') + '<span>' + esc(text) + '</span>';
  h.classList.remove('go');
  void h.offsetWidth;
  h.classList.add('go');
}
