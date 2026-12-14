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
// A caption shows first. If it has a move, the move plays on screen while it is read (no tap needed).
// Continue appears only after the move, and the next caption waits for Continue.
async function say(title, text, action) {
  capShow(title, text);
  if (action) {
    await sleep(1200);
    if (store.demo && store.demo.abort) throw ABORT;
    await action();
    if (store.demo && store.demo.abort) throw ABORT;
  }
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
// The move: the glowing card is tapped and Play sends it, shown on screen for the player (Matt, 14 Dec)
async function tapCard(id) {
  const el = store.els[id];
  store.tour.glow = id;
  store.tour.want = +id;
  store.tour.waiting = false;
  render();
  fingerAt(el);
  await sleep(1200);
  if (el) el.click();
  await sleep(1400);
  const pb = $('#bPlay');
  if (pb && !pb.classList.contains('hidden')) pb.click();
  await until(() => store.tour.waiting, 1e9);
  store.tour.glow = null;
  store.tour.want = null;
  $('#finger').classList.add('hidden');
  render();
  await sleep(700);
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

// The lesson's one game. Hands, face-up and face-down rows, the pile, and the draw order are all fixed.
function scriptDeal(g) {
  const all = allCards(g);
  all.forEach(c => { delete c._uslot; delete c._slot; });
  const take = code => {
    const i = all.findIndex(c => c.rank + c.suit === code);
    if (i < 0) throw new Error('no card ' + code);
    return all.splice(i, 1)[0];
  };
  const me = g.players[0], cp = g.players[1];
  me.hand = ['10D', 'AS', '9C'].map(take);
  me.up = ['3S', '4H', 'KS'].map(take);
  cp.hand = ['3C', '7C', '8D'].map(take);
  g.pile = ['6H'].map(take);
  // draw order: the first card drawn is last in the array (refill takes from the end)
  const order = ['5D', '2H', '3H', '6S', '10H', 'QS', '9S'].map(take);
  me.down = [all.pop(), all.pop(), all.pop()];
  cp.up = [all.pop(), all.pop(), all.pop()];
  cp.down = [all.pop(), all.pop(), all.pop()];
  me.up.forEach((c, i) => { c._uslot = i; });
  cp.up.forEach((c, i) => { c._uslot = i; });
  me.down.forEach((c, i) => { c._slot = i; });
  cp.down.forEach((c, i) => { c._slot = i; });
  g.draw = all.concat(order.slice().reverse());
  g.burned = [];
  g.turn = 0;
  g.phase = 'swap';
  render();
}

// the id of a card in a hand, by its code such as 9C or 10D
const idIn = (hand, spec) => hand.find(c => c.rank === spec.slice(0, -1) && c.suit === spec.slice(-1)).id;

async function startLearn() {
  if (store.demo) return;
  store.demo = { abort: false, release: null };
  document.body.classList.add('slowlesson'); // card moves are slow enough to follow (Matt, 13 Dec)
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

    // ONE game, dealt once (Matt, 14 Dec): the draw pile is set so every refill is known.
    // Pop order: 5D, 2H, 3H, 6S, 10H, QS, 9S. The CPU's moves are scripted to the same game.
    scriptDeal(store.game);
    const g0 = store.game;
    const cid = code => allCards(g0).find(c => c.rank + c.suit === code).id;
    store.tour.cpu = [{ pickup: true }, { id: cid('7C') }, { id: cid('8D') }, { id: cid('9C') }, { id: cid('3C') }];
    store.tour.want = null;
    store.tour.free = true;
    await say('The goal', 'Swap cards in your hand with your face-up cards, then Lock in. Play your hand, then face-up, then face-down. First to empty wins.');
    await say('Your best cards', 'Your 10 and Ace are your best cards. They go face up for the showdown.', () => {
      Shed.swap(g0, 0, idIn(mine(), '10D'), idIn(g0.players[0].up, '3S'));
      Shed.swap(g0, 0, idIn(mine(), 'AS'), idIn(g0.players[0].up, '4H'));
      render();
    });
    store.tour.free = false;
    g0.phase = 'play'; g0.turn = 0;
    render();
    await say('Equal or higher', 'The pile shows a 6. A 9 is higher, so it goes on the pile.', () => tapCard(idIn(mine(), '9C')));
    await say('CPU picks up', 'The CPU has nothing 9 or higher, so it picks up the pile.', cpuMove);
    await say('Any card', 'The pile is empty, so any card goes. Play your 3.', () => tapCard(idIn(mine(), '3S')));
    await say('7 means lower', 'The CPU plays a 7. Your next card must be a 7 or lower.', cpuMove);
    await say('A lower card', 'You play a 5, which is lower than the 7.', () => tapCard(idIn(mine(), '5D')));
    await say('8 skips a go', 'The CPU plays an 8. You miss your go, so the CPU plays again: a 9 on the 8.', async () => { await cpuMove(); await cpuMove(); });
    await say('2 resets', 'You have no card higher than 9, so you play a 2. A 2 resets the pile: any card can go next.', () => tapCard(idIn(mine(), '2H')));
    await say('CPU plays', 'The CPU plays a 3 on the 2.', cpuMove);
    await say('10 burns', 'Your 10 burns the pile, so you go again.', () => tapCard(idIn(mine(), '10H')));
    await sleep(1500);

    finished = true;
  } catch (e) {
    if (e !== ABORT) console.error(e);
  } finally {
    const felt = !!store.tour;
    document.body.classList.remove('slowlesson');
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
