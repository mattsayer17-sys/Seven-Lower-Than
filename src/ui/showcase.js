// Showcase: open the site with ?show and a strip of buttons sets the table up for each new build,
// so it can be seen in seconds without playing a whole game. Solo games only; nothing is saved.
import Shed from '../engine.js';
import { store } from './state.js';
import { render, hint } from './render.js';

const SCENES = [
  { k: 'pair', name: 'Play one / both', tip: 'Tap a Q', set: { pile: ['9'], hand: ['3', '5', 'Q', 'Q', 'K'] } },
  { k: 'big', name: 'Big hand pair', tip: 'Tap a Q: both rise and the fan opens', set: { pile: ['9'], hand: ['2', '2', '4', '5', '5', '6', '7', '7', '8', '9', '10', 'J', 'J', 'Q', 'Q', 'K', 'K', 'A'] } },
  { k: 'sting', name: 'Stinger', tip: 'Play the 3: STINGER over the pile, then the lock', set: { pile: ['9'], hand: ['3', '6', 'K'] } },
  { k: 'burn', name: 'Fireball burn', tip: 'Play the 10', set: { pile: ['5', '9', 'J', 'K'], hand: ['3', '6', '10'] } },
  { k: 'inv', name: 'Invisible on skip', tip: 'The 4 can go on the 8', set: { pile: ['8'], hand: ['3', '4', '10'] } },
  { k: 'flip', name: 'Final card', tip: 'Tap your last face-down card', set: { pile: ['6'], down: ['A'], cpu: ['7', '8'], flip: true } }
];

function scene(s) {
  const g = store.game;
  if (!g || g.online) return;
  store.gen++; // cancel anything still timed from the last move
  const me = g.players[0], cpu = g.players[1];
  const all = [...g.draw, ...g.pile, ...(g.burned || []), ...g.players.flatMap(p => [...p.hand, ...p.up, ...p.down])];
  const take = r => { const i = all.findIndex(c => c.rank === r); return i < 0 ? null : all.splice(i, 1)[0]; };
  g.players.forEach(p => { p.hand = []; p.up = []; p.down = []; p.out = false; });
  g.pile = []; g.burned = []; g.follow = null;
  g.rules = Shed.makeRuleset(store.settings);
  const put = (list, arr) => (list || []).forEach(r => { const c = take(r); if (c) arr.push(c); });
  put(s.set.pile, g.pile);
  put(s.set.hand, me.hand);
  put(s.set.down, me.down);
  if (s.set.cpu) put(s.set.cpu, cpu.hand);
  else ['A', 'A', 'K', 'Q', 'J'].forEach(r => { const c = take(r); if (c) cpu.hand.push(c); });
  if (!s.set.flip) {
    // a normal table: face-up and face-down cards for both, the rest in the draw pile
    for (const p of g.players) for (let i = 0; i < 3; i++) if (all.length > 1) { p.down.push(all.shift()); p.up.push(all.shift()); }
    g.draw = all;
  } else {
    g.draw = []; g.burned = all;
  }
  Shed.sortHand(g.rules, me.hand);
  g.phase = 'play'; g.turn = 0; g.dir = 1;
  Object.assign(store.ui, { sel: [], busy: false, hold: null, big: null, reveal: null, intro: false, swapSel: null });
  const c = document.getElementById('coach');
  if (c) c.remove();
  // jump straight to the new layout instead of every card flying across the table
  const cards = [...document.querySelectorAll('.card')];
  cards.forEach(e => { e.style.transition = 'none'; e.querySelector('.inner') && (e.querySelector('.inner').style.transition = 'none'); });
  render();
  void document.body.offsetHeight;
  requestAnimationFrame(() => requestAnimationFrame(() => cards.forEach(e => { e.style.transition = ''; e.querySelector('.inner') && (e.querySelector('.inner').style.transition = ''); })));
  hint(s.tip);
}

export function initShowcase() {
  let on = false;
  try { on = new URLSearchParams(location.search).has('show'); } catch (e) {}
  if (!on) return;
  const bar = document.createElement('div');
  bar.id = 'showbar';
  bar.innerHTML = '<span>Show me</span>' + SCENES.map((s, i) => '<button class="btn sm" data-i="' + i + '">' + s.name + '</button>').join('');
  document.body.appendChild(bar);
  bar.querySelectorAll('button').forEach(b => b.onclick = () => scene(SCENES[+b.dataset.i]));
}
