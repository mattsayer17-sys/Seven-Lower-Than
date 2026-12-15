import Shed from '../engine.js';
import { $ } from './dom.js';
import { FAST, applyCB, applyFelt, applySkill, save, store } from './state.js';
import { allCards } from './cards.js';
import { render } from './render.js';
import { afterAction, cpuStep, newGame } from './flow.js';
import { prof, unlock } from './profile.js';
import { hideModal } from './sheets.js';

import { humanPlay, humanTap, revealBlind } from './input.js';
import { buzz } from './audio.js';
import { showHome } from './home.js';

const ABORT = {
  abort: 1
};

const chk = () => {
  if (store.demo && store.demo.abort) throw ABORT;
};

const sleep = ms => new Promise(r => setTimeout(r, FAST ? Math.min(ms, 15) : ms)).then(chk);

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

// Reading time and motion time are separate. Background tabs do not consume reading time.
async function hold(ms) {
  do {
    await sleep(50);
    if (!store.demo.paused && !document.hidden) ms -= FAST ? 500 : 50;
  } while (ms > 0 || store.demo.paused);
}

async function explain(title, text, ms = 5000) {
  capShow(title, text);
  await hold(ms);
}

async function setupHand(g) {
  const me = g.players[0];
  const tour = store.tour;
  tour.swaps = 'open';
  tour.focus = me.hand.map(c => c.id);
  render();
  await explain('Your nine cards', 'Empty your hand first, then play the three face-up cards. Finish with the three hidden underneath.', 7500);
  tour.focus = null;
  render();
  await explain('Take turns', 'Play the same rank or higher. Can’t play? Take the pile. Draw back to three while the deck lasts.', 8000);
  for (const [code, target, title, text] of [
    ['10D', '3S', 'Save your best cards', 'Before play, swap any of your three face-up cards with your hand. Save the 10 for later.'],
    ['AS', '4H', 'Keep the King', 'Ace is high and 3 is low. Keep the King and swap the Ace for the 4.']
  ]) {
    const id = idIn(me.hand, code);
    const dest = idIn(me.up, target);
    tour.glow = id;
    tour.exchange = {id, dest};
    render();
    await explain(title, text, 6000);
    tour.exchange = null;
    if (Shed.swap(g, 0, id, dest)) buzz('play');
    tour.glow = id;
    render();
    await hold(1900);
  }
  tour.glow = null;
  tour.lock = true;
  render();
  capShow('Lock in', 'Your 10, Ace and King are ready. Tap Lock in or watch it happen automatically.');
  for (let left = 6000; left > 0 && tour.lock; left -= FAST ? 500 : 50) await hold(50);
  tour.lock = false;
  tour.swaps = 'locked';
  buzz('lock');
  capShow('Locked in', 'No more swaps this game. Play your hand, then the face-up cards, then flip blind.');
  render();
  await hold(5200);
  Shed.startPlay(g);
}

async function guide(title, text, id, demonstrate = false) {
  const tour = store.tour;
  tour.want = tour.glow = id;
  tour.free = id == null;
  tour.waiting = false;
  capShow(title, text);
  render();
  let elapsed = 0, selected = 0;
  while (!tour.waiting) {
    await hold(50);
    if (tour.waiting || store.ui.busy) continue;
    elapsed += FAST ? 500 : 50;
    if (!store.ui.sel.length) {
      if (demonstrate && elapsed >= 5000) humanTap(id);
      continue;
    }
    if (!selected && tour.free) capShow(title, 'Tap Play or tap your card again to send it.');
    selected += FAST ? 500 : 50;
    if (!tour.free && selected >= 1500) humanPlay();
  }
  tour.want = tour.glow = null;
  tour.free = false;
  render();
  await hold(1600);
}

async function cpuMove(readTime = 4800) {
  await until(() => store.tour.waiting && store.game.turn !== 0);
  await hold(readTime);
  store.tour.waiting = false;
  cpuStep();
  await until(() => store.tour.waiting);
  await hold(2000);
}

// Jump to a separate, legal endgame example. Keep all 52 cards and use the
// engine for each play, including the matching blind follow-ups.
async function finishExample(g) {
  capShow('Later in the game', 'The draw pile is empty. They’ve played a Queen. You have one in hand and two face up.');
  const [me, cpu] = g.players;
  const rest = allCards(g);
  const take = code => {
    const i = rest.findIndex(c => c.rank + c.suit === code);
    if (i < 0) throw new Error('Missing ' + code);
    return rest.splice(i, 1)[0];
  };
  me.hand = ['QC'].map(take);
  me.up = ['QD','QH'].map(take);
  me.down = ['6H','5D','AH'].map(take);
  cpu.hand = ['7C','9C'].map(take);
  cpu.up = ['4S','5S','8H'].map(take);
  cpu.down = ['7S','9H','JC'].map(take);
  for (const p of g.players) {
    p.up.forEach((c,i) => { c._uslot = i; });
    p.down.forEach((c,i) => { c._slot = i; });
  }
  g.pile = [take('QS')];
  g.burned = rest;
  g.draw = [];
  g.turn = 0;
  store.ui.busy = true;
  store.tour.ending = true;
  store.tour.swaps = null;
  render();
  await hold(7000);
  async function playCards(pi, cards) {
    const result = Shed.play(g, pi, cards.map(c => c.id));
    if (!result.ok) throw new Error(result.err);
    afterAction(result);
    await hold(2100);
  }
  async function flip() {
    const card = me.down[0];
    const before = g.lastEvent;
    revealBlind(card);
    await until(() => g.lastEvent !== before);
    if (g.lastEvent === before) throw new Error('Blind reveal did not finish');
    await hold(2000);
  }
  await explain('Three Queens', 'Play matching ranks together. Your last hand card can bring both face-up Queens with it.', 6500);
  const queens = Shed.playPool(g, me);
  store.ui.sel = queens.map(c => c.id);
  render();
  await hold(2200);
  store.ui.sel = [];
  capShow('Four of a kind', 'Four Queens clear the pile. Four of any rank in a row do this. You go again.');
  await playCards(0, queens);
  await hold(4700);
  await explain('Three face down', 'After your last face-up card, try a blind match. Here the pile burned, so any card can start.', 7500);
  await flip();
  await explain('Try for another 6', 'Flip again for a match. Another 6 joins the play. A miss goes into your hand.', 6500);
  await flip();
  await explain('The 5 stays with you', 'You missed, so keep just the 5. Your opponent plays a 7.', 5000);
  await playCards(1, [cpu.hand[0]]);
  await explain('Back to your hand', 'The 7 allows a 5. Play it before you turn over your last hidden card.', 5200);
  await playCards(0, me.hand);
  capShow('One card left', 'They play a 9. Your last blind card must match or beat it, or you take the pile.');
  await playCards(1, [cpu.hand[0]]);
  await hold(4400);
  capShow('The final flip', 'Can you beat the 9?');
  await flip();
  await explain('Ace beats 9', 'Your Ace plays. No cards left in your hand, face up or face down.', 4600);
}

// The opening deal. Hands, face-up and face-down rows, the pile, and the draw order are all fixed.
function rigTour(g) {
  store.tour = {manual:true, ready:false, waiting:false, glow:null, cpu:[]};
  const all = allCards(g);
  all.forEach(c => { delete c._uslot; delete c._slot; });
  const take = code => {
    const i = all.findIndex(c => c.rank + c.suit === code);
    if (i < 0) throw new Error('no card ' + code);
    return all.splice(i, 1)[0];
  };
  const me = g.players[0], cp = g.players[1];
  me.hand = ['10D', 'AS', 'JC'].map(take);
  me.up = ['3S', '4H', 'KS'].map(take);
  cp.hand = ['QD', '7C', '8D'].map(take);
  g.pile = []; // a game starts with an empty pile (Matt, 14 Dec)
  // draw order: the first card drawn is last in the array (refill takes from the end)
  const order = ['5D', '3C', '2H', '9D', '5S', '10H', '4D', '3D', '4C', '6C'].map(take);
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
}

// the id of a card in a hand, by its code such as 9C or 10D
const idIn = (hand, spec) => hand.find(c => c.rank === spec.slice(0, -1) && c.suit === spec.slice(-1)).id;

function restoreSettings(snap) {
  if (!snap) return;
  Object.keys(store.settings).forEach(k => delete store.settings[k]);
  Object.assign(store.settings, JSON.parse(snap));
  save();
  applySkill();
  applyFelt();
  applyCB();
}

async function startLearn() {
  if (store.demo) return;
  store.demo = { abort: false, release: null };

  const theme = document.querySelector('meta[name="theme-color"]');
  const previousTheme = theme.content;
  const pause = $('#capPause');
  pause.onclick = () => {
    store.demo.paused = !store.demo.paused;
    pause.textContent = store.demo.paused ? 'Resume' : 'Pause';
  };
  const snap = JSON.stringify(store.settings);
  let finished = false;
  try {
    Object.assign(store.settings, { skipOn: true, skipRank: '8', sevensLower: true, lowerRank: '7', transparentOn: false, custom: [], players: 2 });
    store.settings.cpu = store.settings.cpu.map(() => 'normal');
    $('#app').classList.add('walk');
    theme.content = '#10503a';
    hideModal();
    if ($('#trules')) $('#trules').remove(); // a standard card left behind the home sheet must not stand in for the lesson's
    newGame({ tour: true });
    capShow('First out wins', 'Get rid of all your cards. You each get three face down, three face up and a private hand of three.');
    await until(() => store.tour && store.tour.ready, 15000);
    store.tour.manual = true;
    const mine = () => store.game.players[0].hand;

    // The opening has a fixed draw order. The ending is a separate example.

    const g0 = store.game;
    await setupHand(g0);
    const cid = code => allCards(g0).find(c => c.rank + c.suit === code).id;
    store.tour.cpu = ['7C','8D','QD','3C'].map(code => ({id:cid(code)})).concat({pickup:true}, {id:cid('9D')});
    const play = (code, title, text, demo) => guide(title, text, idIn(mine(), code), demo);
    await play('3S', '1 of 5 · You start', 'Lowest card starts, ignoring action cards (2, 7, 8 and 10). Tap your 3.');
    capShow('Match or beat it', 'You draw back to three while the deck lasts. They must match your 3 or play higher.');
    await cpuMove(5800);
    await play('4H', '2 of 5 · Seven goes low', 'Match the 7 to pass the rule on, or play lower to end it. Try your 4.');
    capShow('Eight skips you', 'Their 8 skips your turn. With two players, they go twice in a row.');
    await cpuMove();
    await cpuMove(1100);
    await play('2H', '3 of 5 · Reset', 'The 2 resets play. The pile stays, but any card can follow.', true);
    capShow('Fresh start', 'They can play anything on your 2.');
    await cpuMove();
    await play('JC', '4 of 5 · Play higher', 'Watch your Jack beat their 3.', true);
    capShow('They pick up', 'They can’t match or beat your Jack, so they take the pile.');
    await cpuMove();
    await play('5D', 'You lead again', 'After a pickup, any card can lead. Watch the 5 start a new pile.', true);
    capShow('They play a 9', 'Their 9 beats your 5. Your 10 can clear both cards.');
    await cpuMove();
    await play('10H', '5 of 5 · Burn the pile', 'Play your 10 to move the pile to the discard pile. You go again.');
    await guide('Your turn again', store.settings.oneTap ? 'Tap any card to start again.' : 'Double-tap any card to play it, or tap once and press Play.', null);
    await finishExample(g0);
    capShow('You’re out!', 'You played every card. The last player holding cards is the Shiphead.');
    $('#capNext').textContent = 'Finish';
    $('#capNext').classList.remove('hidden');
    await new Promise(resolve => { store.demo.release = resolve; });
    chk();
    finished = true;
  } catch (e) {
    if (e !== ABORT) console.error(e);
  } finally {
    const felt = !!store.tour;
    pause.onclick = null;
    pause.textContent = 'Pause';
    store.ui.reveal = store.ui.swapSel = null;
    $('#capNext').textContent = 'Continue';
    store.demo = null;
    $('#cap').classList.add('hidden');
    $('#finger').classList.add('hidden');
    $('#capNext').classList.add('hidden');
    $('#app').classList.remove('walk');
    theme.content = previousTheme;
    restoreSettings(snap);
    if (felt) {
      store.tour = null;
      $('#table').classList.remove('slowmo');
      newGame({lobby:true});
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
