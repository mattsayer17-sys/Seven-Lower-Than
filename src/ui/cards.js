import Shed from '../engine.js';
import { store } from './state.js';
import { humanTap, onDown } from './input.js';

// ---------- card drawing ----------
const PIPS = {
  '2': [[50, 14], [50, 86]],
  '3': [[50, 14], [50, 50], [50, 86]],
  '4': [[30, 14], [70, 14], [30, 86], [70, 86]],
  '5': [[30, 14], [70, 14], [50, 50], [30, 86], [70, 86]],
  '6': [[30, 14], [70, 14], [30, 50], [70, 50], [30, 86], [70, 86]],
  '7': [[30, 14], [70, 14], [50, 32], [30, 50], [70, 50], [30, 86], [70, 86]],
  '8': [[30, 14], [70, 14], [50, 32], [30, 50], [70, 50], [50, 68], [30, 86], [70, 86]],
  '9': [[30, 13], [70, 13], [30, 38], [70, 38], [50, 50], [30, 62], [70, 62], [30, 87], [70, 87]],
  '10': [[30, 13], [70, 13], [50, 25], [30, 38], [70, 38], [30, 62], [70, 62], [50, 75], [30, 87], [70, 87]]
};

const sv = (s, cls) => '<svg' + (cls ? ' class="' + cls + '"' : '') + ' viewBox="0 0 100 100"><use href="#s-' + s + '"/></svg>';

// Symbols on the card face, one per rule (Matt, 11 Dec). Shown only when the table's rules give that rank the effect.
const RSYM = {
  joker: '<svg viewBox="0 0 100 100"><path fill="currentColor" d="M28 82 6 56C-7 32 17 21 28 40 40 21 62 32 50 56Z M72 10 96 45 72 80 48 45Z"/></svg>',
  burn: '<svg viewBox="0 0 32 32" fill="none"><path fill="#ff663e" d="M14 1Q27 9 22 17Q26 16 26 11C37 34 2 37 4 19Q5 14 10 10Q9 16 12 16Q17 10 14 1"/><path fill="#ffda70" d="M17 13C16 20 8 21 12 27Q17 32 21 26Q24 21 17 13"/></svg>',
  // four of a kind: four cards in a stack, so it never shares the flame of a 10 (Matt, 13 Dec)
  quad: '<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="8" stroke-linejoin="round"><rect x="8" y="32" width="28" height="42" rx="4"/><rect x="26" y="24" width="28" height="42" rx="4"/><rect x="44" y="16" width="28" height="42" rx="4"/><rect x="62" y="8" width="28" height="42" rx="4"/></svg>',
  lower: '<svg viewBox="0 0 100 100"><path d="M50 16V80M28 58L50 80L72 58" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  reset: '<svg viewBox="0 0 100 100"><path d="M78 50A28 28 0 1 1 68 28" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/><path d="M66 12L70 30L52 34" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // stinger: steel sting with red edge, wings behind the upper body (Matt, 13 Dec, round 11 option 1)
  stinger: '<svg viewBox="0 0 100 100"><g transform="rotate(-22 50 50) translate(-13 -6) scale(1.26 1.05)"><ellipse cx="36" cy="38" rx="11" ry="6.5" fill="#eef9ff" stroke="#6fb8dc" stroke-width="2" transform="rotate(-35 36 38)"/><ellipse cx="64" cy="38" rx="11" ry="6.5" fill="#eef9ff" stroke="#6fb8dc" stroke-width="2" transform="rotate(35 64 38)"/><ellipse cx="50" cy="48" rx="10" ry="19" fill="#f7b500" stroke="#1f1606" stroke-width="2.5"/><path d="M40 40H60M40 50H60" stroke="#1f1606" stroke-width="4.5"/><circle cx="50" cy="22" r="7.5" fill="#f7b500" stroke="#1f1606" stroke-width="2.5"/><circle cx="46.8" cy="21" r="1.7" fill="#1f1606"/><circle cx="53.2" cy="21" r="1.7" fill="#1f1606"/><path d="M42.5 62L57.5 62L52 84L50 100L48 84Z" fill="#b9c2cc" stroke="#d7261e" stroke-width="2.2" stroke-linejoin="round"/><path d="M50 64V97" stroke="#fff" stroke-width="1.8" stroke-linecap="round" opacity=".7"/></g></svg>',
  // invisible card: brass dotted face with heavy dots (Matt, 13 Dec, V1)
  transparent: '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width="6"/><circle cx="36" cy="40" r="5.5" fill="currentColor"/><circle cx="64" cy="40" r="5.5" fill="currentColor"/><circle cx="30" cy="62" r="4.5" fill="currentColor"/><circle cx="41" cy="62" r="4.5" fill="currentColor"/><circle cx="50" cy="62" r="4.5" fill="currentColor"/><circle cx="59" cy="62" r="4.5" fill="currentColor"/><circle cx="70" cy="62" r="4.5" fill="currentColor"/></svg>',
  // skip: music-style skip, two forward triangles and an end bar (Matt chose K1, 13 Dec)
  skip: '<svg viewBox="0 0 100 100"><path d="M12 24L52 50L12 76Z" fill="currentColor"/><path d="M48 24L88 50L48 76Z" fill="currentColor"/><rect x="82" y="22" width="8" height="56" rx="2" fill="currentColor"/></svg>',
  reverse: '<svg viewBox="0 0 100 100"><path d="M14 36H84M66 20L84 36L66 52M86 64H16M34 48L16 64L34 80" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  again: '<svg viewBox="0 0 100 100"><path d="M18 26L48 50L18 74M52 26L82 50L52 74" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pickup: '<svg viewBox="0 0 100 100"><path d="M50 12V56M32 40L50 58L68 40M18 82H82" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  redNext: '<svg viewBox="0 0 100 100"><path d="M50 86L16 52A18 18 0 0 1 50 30A18 18 0 0 1 84 52Z" fill="currentColor"/></svg>',
  blackNext: '<svg viewBox="0 0 100 100"><path d="M50 12C40 34 18 46 18 64A18 18 0 0 0 54 70L46 86H54L62 70A18 18 0 0 0 82 64C82 46 60 34 50 12Z" fill="currentColor"/></svg>'
};

// Keep the reference badges in guides. On a powered card the symbol owns the centre.
const actionFaces = {
  joker: `<svg viewBox="-55 -55 110 110">
    <path fill="#c42640" d="M-24 19L-37 31L-15 30L0 44L15 30L37 31L24 19"/>
    <circle cy="4" r="26" fill="#ffdfae" stroke="#122947" stroke-width="4"/>
    <path fill="#122947" d="M-27 0Q-30 -24 -44 -20Q-36 -42 -12 -25L0 -45L12 -25Q36 -42 44 -20Q30 -24 27 0Q0 -12 -27 0"/>
    <path fill="#c42640" d="M-24 -5Q-27 -22 -39 -23Q-17 -37 -7 -10M24 -5Q27 -22 39 -23Q17 -37 7 -10"/>
    <path d="M-26 -3Q0 -13 26 -3" fill="none" stroke="#f6b839" stroke-width="5"/>
    <circle cy="-43" r="5" fill="#d89928"/>
    <g fill="#c42640"><use href="#s-H" x="-52" y="-26" width="20" height="20"/><use href="#s-D" x="32" y="-26" width="20" height="20"/></g>
    <circle class="wink" cx="-10" cy="4" r="4"/><circle cx="10" cy="4" r="4"/>
    <g fill="#ef8869"><circle cx="-18" cy="12" r="3.5"/><circle cx="18" cy="12" r="3.5"/></g>
    <g class="laugh"><path d="M-15 11Q0 16 15 11Q0 35 -15 11"/><path fill="white" d="M-10 13Q0 16 10 13Q0 21 -10 13"/><path fill="#c42640" d="M-6 21Q0 16 6 21Q0 25 -6 21"/></g>
  </svg>`,
  reset: '<svg viewBox="-50 -50 100 100" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><circle r="30" stroke-dasharray="157 200"/><path d="M17 -12L30 1L43 -12" transform="rotate(300)"/></svg>',
  burn: `<svg viewBox="-50 -50 100 100">
    <path fill="#e63420" d="M0 40C-27 40 -42 17 -26 -10Q-24 1 -16 0Q-5 -14 -10 -41Q17 -24 16 -5Q22 -7 23 -19C42 9 29 40 0 40"/>
    <path fill="#ff8a17" d="M0 37Q-24 35 -18 6L-10 13Q2 0 1 -23Q34 31 0 37"/>
    <path fill="#ffdc57" d="M0 36Q-16 32 1 1Q19 32 0 36"/>
    <path fill="#fffdf6" d="M0 35Q-6 32 2 19Q9 34 0 35"/>
    <g fill="#f68619" opacity="0"><circle cx="-24" cy="-14" r="3"/><circle cx="19" cy="-23" r="2.5"/><circle cx="-16" cy="-27" r="2"/></g>
  </svg>`,
  lower: RSYM.lower, skip: RSYM.skip, transparent: RSYM.transparent, stinger: RSYM.stinger
};

function ruleSym(c) {
  const r = store.game && store.game.rules;
  const eff = r && r.ranks && r.ranks[c.rank] && r.ranks[c.rank].effect;
  if (actionFaces[eff]) return '<div class="rsym action ' + eff + '" aria-hidden="true">' + actionFaces[eff] + '</div>';
  return eff && RSYM[eff] ? '<div class="rsym ' + eff + '" aria-hidden="true">' + RSYM[eff] + '</div>' : '';
}

// Each court is drawn twice around the centre of the card, like a printed deck.
function portrait(c) {
  const gold = '#eac16d', ink = '#13254a';
  const trim = Shed.RED[c.suit] ? '#bb2439' : '#335685';
  const hat = {
    K: 'M8 6L21 16L30 3L39 16L52 6L47 24H13Z',
    Q: 'M10 23L7 11L19 16L22 7L30 13L38 7L41 16L53 11L50 23Z',
    J: 'M7 22Q13 -4 44 8L54 18L45 24Z'
  };
  const half = `<path fill="${trim}" d="M0 61V9L60 60V73Z"/>
    <path fill="${ink}" d="M9 58L13 18H46L50 52L60 56V60H0Z"/>
    <path fill="#ffe3ac" d="M21 22H44V31L49 36L44 37L42 44L33 46V53L21 47Z"/>
    <path fill="${gold}" d="${hat[c.rank]}"/>
    <path fill="${trim}" d="M11 18H49V24H11Z"/>
    <path fill="#fff2c7" d="M30 15L35 21L30 26L25 21Z"/>
    <path fill="${ink}" d="M33 29L43 28L39 32Z M37 39H44L41 41Z"/>
    <path stroke="${gold}" stroke-width="2" fill="none" d="M16 26Q22 35 11 46M21 26Q27 36 16 48"/>
    ${c.rank === 'K' ? '<path fill="#13254a" d="M25 31L36 42L43 43L38 55L25 48Z"/>' : ''}
    <path fill="${trim}" d="M0 60V51L17 44L44 60Z"/>
    <path stroke="${gold}" stroke-width="4" d="M5 50L21 60M16 45L41 60"/>
    <path fill="${gold}" d="M51 47L56 54L51 61L46 54Z"/>`;
  return `<svg class="royal" viewBox="0 0 60 120" preserveAspectRatio="none" aria-hidden="true"><rect width="60" height="120" fill="#fbefd4"/>${half}<g transform="rotate(180 30 60)">${half}</g><path stroke="${gold}" stroke-width="3" d="M0 60H60"/></svg>`;
}

export function displayCard(rank, suit) {
  return rank ? faceHTML({ rank, suit }, false) : '<div class="back"></div>';
}

function faceHTML(c, effects = true) {
  if (c.hidden) return '<div class="front"></div>';
  const badge = effects ? ruleSym(c) : '';
  if (badge && c.rank === 'Joker') return '<div class="front jokerFace"><b>JOKER</b>' + badge + '<b>JOKER</b></div>';
  if (c.rank==='Joker') return '<div class="front jokerFace"><svg viewBox="0 0 100 140" aria-label="Joker"><rect x="4" y="4" width="92" height="132" rx="7" fill="#fffaf0" stroke="#c69442"/><g fill="#132344" font-family="Georgia,serif" font-size="12" font-weight="bold" text-anchor="middle"><text x="50" y="19" letter-spacing="2">JOKER</text><text transform="rotate(180 50 70)" x="50" y="19" letter-spacing="2">JOKER</text></g><g stroke="#132344" stroke-width="2"><path fill="#c5253c" d="M24 68Q23 45 12 43Q30 34 40 51Q39 40 50 29Q61 40 60 51Q70 34 88 43Q77 45 76 68Z"/><path fill="#14264b" d="M40 62Q44 36 50 30Q56 36 60 62Z"/><path d="M26 64Q50 53 74 64L68 84 50 100 32 84Z" fill="#f4d094"/><path d="M30 69 46 74 50 81 54 74 70 69 63 81H37Z" fill="#192849"/><path d="M41 86Q50 95 59 86" fill="none"/><g fill="#f4c558"><circle cx="12" cy="43" r="4"/><circle cx="50" cy="29" r="4"/><circle cx="88" cy="43" r="4"/></g></g><path fill="#c5253c" d="M50 118 42 108Q40 101 50 105Q60 101 58 108Z"/></svg>'+(effects?ruleSym(c):'')+'</div>';
  const red = Shed.RED[c.suit] ? ' red' : '';
  let art = '';
  if (badge) art = badge;
  else if (PIPS[c.rank]) art = '<div class="art">' + PIPS[c.rank].map(([x, y]) => '<span class="p' + (y > 50 ? ' f' : '') + '" style="left:' + x + '%;top:' + y + '%">' + sv(c.suit) + '</span>').join('') + '</div>';else if (c.rank === 'A') art = '<div class="art"><span class="p ace" style="left:50%;top:50%">' + sv(c.suit) + '</span></div>';else {
    art = portrait(c);
  }
  const idx = '<b>' + c.rank + '</b>' + sv(c.suit);
  return '<div class="front s' + c.suit + red + '"><div class="idx tl">' + idx + '</div><div class="idx br">' + idx + '</div>' + art + '</div>';
}

function buildCard(c) {
  const d = document.createElement('div');
  d.className = 'card down nt';
  d.dataset.id = c.id;
  d.style.setProperty('--drift', '-' + (c.id * 317 % 5300) + 'ms');
  d.innerHTML = '<div class="inner">' + faceHTML(c) + '<div class="back"></div></div>';
  // read the id off the element, because online a card element can be handed to a different card
  let pressed;
  d.addEventListener('click', e => {
    const start = pressed;
    pressed = null;
    if (store.ui.suppress) return;
    if (e.detail && start && (start.game !== store.game || start.id !== d.dataset.id ||
        start.event !== store.game.lastEvent || (start.version !== store.game.version && !start.pending))) return;
    humanTap(+d.dataset.id);
  });
  d.addEventListener('pointerdown', e => {
    pressed = { pending: store.game.pending, game: store.game, id: d.dataset.id, event: store.game.lastEvent, version: store.game.version };
    onDown(e, +d.dataset.id);
  });
  d.addEventListener('pointercancel', () => { pressed = null; });
  return d;
}

function allCards(g) {
  const a = [];
  g.draw.forEach(c => a.push(c));
  g.pile.forEach(c => a.push(c));
  g.burned.forEach(c => a.push(c));
  g.players.forEach(p => {
    p.hand.concat(p.up, p.down).forEach(c => a.push(c));
  });
  return a;
}

// ---------- online: a card element follows a card as it becomes known ----------

function showFace(el, c) {
  const f = el.querySelector('.front');
  if (f) f.outerHTML = faceHTML(c);
}

// The element for card `from` now shows card `to` (same element, new id and face).
function rekeyCard(from, to) {
  const el = store.els[from.id];
  if (!el) return;
  if (from.id !== to.id) {
    delete store.els[from.id];
    store.els[to.id] = el;
    el.dataset.id = to.id;
  }
  showFace(el, to);
}

// A whole new picture of the table arrived. Keep every element that still has a card, hand spare ones to new cards.
function adoptElements(g) {
  // Every snapshot creates fresh placeholders. Keep anonymous backs in their
  // own slots even when we miss a move or another seat changes hand size.
  const before = store.game;
  if (before?.matchCode === g.matchCode && before?.seats?.length === g.seats?.length &&
      before?.seats?.every((id,i) => id === g.seats[i])) {
    const anchor = (old, fresh) => {
      fresh.forEach((c,i) => {
        if (c.hidden && c.id < 0 && old[i]?.hidden && old[i].id < 0) c.id = old[i].id;
      });
    };
    anchor(before.draw, g.draw);
    anchor(before.burned, g.burned);
    g.players.forEach((p,i) => {
      if (!i) return;
      anchor(before.players[i].hand,p.hand);
      anchor(before.players[i].down,p.down);
    });
  }
  const cards = allCards(g), want = new Set(cards.map(c => c.id));
  const spare = Object.keys(store.els).filter(id => !want.has(+id)).map(id => ({ id: +id, el: store.els[id] }));
  spare.forEach(s => delete store.els[s.id]);
  cards.forEach(c => {
    if (store.els[c.id]) {
      // A retained ID has the same face unless its visibility changed.
      // Replacing the front during a flight also interrupts its animation.
      const face = store.els[c.id].querySelector('.front');
      if (face && face.hasChildNodes() === !!c.hidden) showFace(store.els[c.id], c);
      return;
    }
    const s = spare.pop();
    if (s) {
      s.el.dataset.id = c.id;
      showFace(s.el, c);
      store.els[c.id] = s.el;
    } else {
      const el = buildCard(c);
      el.classList.remove('nt');
      store.els[c.id] = el;
      document.getElementById('cards').appendChild(el);
    }
  });
  spare.forEach(s => s.el.remove());
  // a resync can land mid-deal: drop the deal's staggered delays so every card goes straight to its new place
  Object.values(store.els).forEach(el => { el.style.transitionDelay = ''; el.style.animationDelay = ''; el.classList.remove('fly'); if (el.firstChild) el.firstChild.style.transitionDelay = ''; });
}

// ---------- new game: blank felt, then the deck, then the deal ----------

function findCard(id) {
  const g = store.game;
  for (const c of g.draw) if (c.id === id) return c;
  for (const c of g.pile) if (c.id === id) return c;
  for (const c of g.burned) if (c.id === id) return c;
  for (const p of g.players) for (const c of p.hand.concat(p.up, p.down)) if (c.id === id) return c;
  return null;
}

export { adoptElements, allCards, buildCard, findCard, RSYM, rekeyCard };
