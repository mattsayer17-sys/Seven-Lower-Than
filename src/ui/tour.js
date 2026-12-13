import Shed from '../engine.js';
import { $ } from './dom.js';
import { FAST, applyCB, applyFelt, applySkill, save, store } from './state.js';
import { allCards } from './cards.js';
import { render } from './render.js';
import { cpuStep, newGame } from './flow.js';
import { prof, unlock } from './profile.js';
import { hideModal } from './sheets.js';
import { showTableRules } from './tablerules.js';
import { showHome } from './home.js';

function rigTour(g) {
  const all = allCards(g);
  const take = (r, su) => all.splice(all.findIndex(c => c.rank === r && c.suit === su), 1)[0];
  const me = g.players[0],
    cp = g.players[1];
  const nine = take('9', 'C'),
    queen = take('Q', 'D'),
    five = take('5', 'H');
  me.hand = [five, nine, queen];
  me.up = [take('K', 'S'), take('3', 'D'), take('7', 'H')];
  me.down = [take('6', 'C'), take('J', 'D'), take('2', 'S')];
  const king = take('K', 'C');
  cp.hand = [king, take('4', 'H'), take('3', 'C')];
  cp.up = [take('4', 'D'), take('5', 'S'), take('9', 'D')];
  cp.down = [take('3', 'S'), take('4', 'S'), take('5', 'C')];
  const six = take('6', 'H'),
    ten = take('10', 'D'),
    eight = take('8', 'H'),
    cpuDraw = take('3', 'H');
  g.pile = [six];
  g.burned = [];
  g.draw = all;
  g.draw.push(eight, cpuDraw, ten); // pops: ten (you), 3H (CPU), 8H (you)
  store.tour = {
    manual: true,
    ready: false,
    waiting: false,
    glow: null,
    cpu: [{
      id: king.id
    }, {
      pickup: true
    }],
    ids: {
      nine: nine.id,
      ten: ten.id,
      eight: eight.id,
      queen: queen.id
    }
  };
}

const ABORT = {
  abort: 1
};

const chk = () => {
  if (store.demo && store.demo.abort) throw ABORT;
};

const sleep = ms => new Promise(r => setTimeout(r, FAST ? Math.min(ms, 15) : store.settings.fast ? Math.round(ms * .45) : ms)).then(chk);

const until = async (fn, max) => {
  const t0 = Date.now();
  while (!fn() && Date.now() - t0 < (max || 9000)) {
    await new Promise(r => setTimeout(r, 40));
    chk();
  }
};

function capShow(title, text) {
  $('#capT').innerHTML = '<b>' + title + '</b>' + text;
  $('#cap').classList.remove('hidden');
  $('#capNext').classList.add('hidden');
}

// a caption that stays until the player presses Continue (Skip lesson still quits)
async function say(title, text) {
  capShow(title, text);
  $('#capNext').classList.remove('hidden');
  await new Promise(r => { if (store.demo) store.demo.release = r; else r(); });
  if (store.demo) store.demo.release = null;
  chk();
  $('#capNext').classList.add('hidden');
}

function fingerAt(el) {
  const f = $('#finger'),
    a = $('#app').getBoundingClientRect(),
    r = el.getBoundingClientRect();
  f.classList.remove('hidden');
  f.style.transform = 'translate(' + (r.left - a.left + r.width / 2) + 'px,' + (r.top - a.top + r.height / 2) + 'px)';
}


// The player makes this move: the glowing card is the only one that takes a tap (input.js), then Play sends it.
// After 20 seconds with no move, the caption says what to do (nobody is left stuck on a step).
async function tapCard(id) {
  const el = store.els[id];
  store.tour.glow = id;
  store.tour.want = +id;
  store.tour.waiting = false;
  render();
  fingerAt(el);
  // the move is shown, not made by the player (Matt, 13 Dec): the glowing card slides to the pile after a beat
  await sleep(1800);
  if (store.demo && store.demo.abort) throw ABORT;
  if (el) el.click();
  await sleep(900);
  const pb = $('#bPlay');
  if (pb && !pb.classList.contains('hidden')) pb.click();
  await until(() => store.tour.waiting, 1e9);
  store.tour.glow = null;
  store.tour.want = null;
  $('#finger').classList.add('hidden');
  render();
  await sleep(500);
}

async function cpuMove() {
  await until(() => store.tour.waiting && store.game.turn !== 0);
  await sleep(500);
  store.tour.waiting = false;
  cpuStep();
  await until(() => store.tour.waiting);
  await sleep(500);
}

function restoreSettings(snap) {
  if (!snap) return;
  Object.keys(store.settings).forEach(k => delete store.settings[k]);
  Object.assign(store.settings, JSON.parse(snap));
  save();
  applySkill();
  applyFelt();
  applyCB();
}

// 14 Dec (Matt): "New to Shiphead?" is one short lesson on the felt: one rule card, then three example hands,
// then the home screen. Skip or X at any time goes to home too. Taps are the player's own; the computer's moves are scripted.
function setHands(g, pileSpec, meSpec, cpuSpec) {
  const all = allCards(g);
  // clear the stored face-up slots from the last hand, or the new face-up cards overlap (render.js reads _uslot)
  all.forEach(c => { delete c._uslot; delete c._slot; });
  const take = spec => {
    const r = spec.slice(0, -1), s = spec.slice(-1);
    const i = all.findIndex(c => c.rank === r && c.suit === s);
    if (i < 0) throw new Error('no card ' + spec);
    return all.splice(i, 1)[0];
  };
  const me = g.players[0], cp = g.players[1];
  // named cards first, so a face-down pick can never take one of them
  me.hand = meSpec.map(take);
  cp.hand = cpuSpec.map(take);
  g.pile = pileSpec.map(take);
  // three face up and three face down each, as in a normal deal, so the swap can be shown (Matt, 13 Dec)
  me.up = [all.pop(), all.pop(), all.pop()];
  me.down = [all.pop(), all.pop(), all.pop()];
  cp.up = [all.pop(), all.pop(), all.pop()];
  cp.down = [all.pop(), all.pop(), all.pop()];
  me.up.forEach((c, i) => { c._uslot = i; });
  cp.up.forEach((c, i) => { c._uslot = i; });
  me.down.forEach((c, i) => { c._slot = i; });
  cp.down.forEach((c, i) => { c._slot = i; });
  g.burned = [];
  g.draw = all;
  g.turn = 0;
  g.phase = 'play';
  render();
}

// the id of a card in a hand, by its code such as 9C or 10D
const idIn = (hand, spec) => hand.find(c => c.rank === spec.slice(0, -1) && c.suit === spec.slice(-1)).id;

async function startLearn() {
  if (store.demo) return;
  store.demo = { abort: false, release: null };
  const snap = JSON.stringify(store.settings);
  let finished = false;
  try {
    Object.assign(store.settings, { skipOn: true, skipRank: '8', sevensLower: true, lowerRank: '7', transparentOn: false, custom: [], players: 2 });
    store.settings.cpu = store.settings.cpu.map(() => 'normal');
    $('#app').classList.add('walk');
    hideModal();
    if ($('#trules')) $('#trules').remove(); // a standard card left behind the home sheet must not stand in for the lesson's
    newGame({ tour: true });
    await until(() => store.tour && store.tour.ready, 15000);
    store.tour.manual = true;
    const mine = () => store.game.players[0].hand;

    // the one rule screen: the magic cards, shown until the player closes it
    showTableRules(true);
    const xBtn = $('#trX');
    if (xBtn) xBtn.addEventListener('click', () => { store.demo.abort = true; }); // X quits the lesson, to home; Got it carries on
    await until(() => !$('#trules') || store.demo.abort, 600000);
    if (store.demo.abort) throw ABORT;

    // hand 1: swap first, then equal or higher, then 10 burns the pile
    setHands(store.game, ['6H'], ['9C', '10D', '3S'], ['3C', '5C', '4D']);
    store.tour.cpu = [{ pickup: true }];
    // the player makes the swap (Matt, 13 Dec: try it, do not just read it)
    const g0 = store.game;
    g0.phase = 'swap';
    store.tour.want = null; // any card may be traded in this step
    store.tour.free = true; // taps are open for the swap, not gated by a glowing card
    await say('The goal', 'Swap your face-up cards with cards from your hand as many times as you like, then press Lock in. Keep 3 cards in your hand by drawing. When the draw pile is empty, play your hand, then your 3 face-up cards, then your 3 face-down cards. First to play every card wins.');
    // any face-up card may be swapped; the player locks in when done (Lock in button, shown for this step only)
    await say('Swap first', 'The 3 from your hand swaps with a face-up card. You can swap as many times as you like.');
    const me0 = g0.players[0];
    // the 3 is swapped: the 9 and 10 the next steps need stay in hand
    const handTen = me0.hand.find(c => c.rank === '3' && c.suit === 'S') || me0.hand.find(c => c.rank !== '9' && c.rank !== '10') || me0.hand[0];
    const upSlot = me0.up[0];
    Shed.swap(g0, 0, handTen.id, upSlot.id);
    render();
    await sleep(1300);
    if (store.demo.abort) throw ABORT;
    await say('Lock in', 'Lock in when you are happy. Then the game starts.');
    store.tour.free = false;
    if (store.demo.abort) throw ABORT;
    // the example hands need the 9 and the 10 in hand: put a traded-away 9 back
    const has = (list, code) => list.some(c => c.rank + c.suit === code);
    if (!has(g0.players[0].hand, '9C') && has(g0.players[0].up, '9C')) {
      const incoming = g0.players[0].hand.find(c => c.rank + c.suit !== '10D');
      const nine = g0.players[0].up.find(c => c.rank + c.suit === '9C');
      if (incoming) Shed.swap(g0, 0, incoming.id, nine.id);
    }
    g0.phase = 'play'; g0.turn = 0;
    render();
    await sleep(800);
    await say('Equal or higher', 'The pile shows a 6. A 9 is higher, so it goes on the pile.');
    await tapCard(idIn(mine(), '9C'));
    await say('CPU picks up', 'The CPU has nothing 9 or higher, so it picks up the pile.');
    await cpuMove();
    await say('10 burns', 'A 10 burns the pile. You go again.');
    await tapCard(idIn(mine(), '10D'));
    await sleep(1500);

    // hand 2: 7 means lower, 8 skips a go
    setHands(store.game, ['6D'], ['2H', '7S', '8D'], ['4H', 'KD', 'QS']);
    store.tour.cpu = [{ id: idIn(store.game.players[1].hand, '4H') }];
    await say('2 resets', 'The 2 goes on anything. The next card can be any rank.');
    await tapCard(idIn(mine(), '2H'));
    await sleep(1200);
    await say('CPU plays', 'The CPU plays a 4.');
    await cpuMove();
    await say('7 means lower', 'The 7 is played. The next player must play a 7 or lower.');
    // the CPU drew a 5 after its last go, so it can answer the 7 with a lower card (set before the 7 goes)
    store.tour.cpu = [{ id: idIn(store.game.players[1].hand, '5S') }];
    await tapCard(idIn(mine(), '7S'));
    await say('CPU plays', 'It plays a 5, which is lower than the 7.');
    await cpuMove();
    await say('8 skips a go', 'The 8 is played. The next player misses their go.');
    await tapCard(idIn(mine(), '8D'));
    await sleep(1500);

    // hand 3: ace is high
    setHands(store.game, ['QH'], ['AS', '5C', '3D'], ['9H', '4S', '6D']);
    store.tour.cpu = [{ pickup: true }];
    await say('Ace is high', 'The Ace is the highest card. It beats the Queen.');
    await tapCard(idIn(mine(), 'AS'));
    await say('CPU picks up', 'Nothing beats an Ace, so the CPU picks up the pile.');
    await cpuMove();
    await sleep(1500);
    finished = true;
  } catch (e) {
    if (e !== ABORT) console.error(e);
  } finally {
    const felt = !!store.tour;
    store.demo = null;
    $('#cap').classList.add('hidden');
    $('#finger').classList.add('hidden');
    $('#capNext').classList.add('hidden');
    $('#app').classList.remove('walk');
    restoreSettings(snap);
    if (felt) {
      store.tour = null;
      newGame();
    }
    if (finished) unlock('tour');
    showHome(); // finished, Skip or X: the Daily Deal, Play a game and How to play choices
  }
}

function offerTour() {
  const p = prof();
  if (!p || p.flags.offer || store.tour || store.demo || store.ui.intro) return;
  p.flags.offer = true;
  save();
  $('#offer').classList.remove('hidden');
}

// ---------- chat: humans only, floats over the felt, never takes space from the cards ----------

// every 'tour' entry point (offer, Setup, the welcome sheet, the primer) now runs the short lesson (Matt, 14 Dec)
const startDemo = startLearn;

export { offerTour, rigTour, startDemo, startLearn };
