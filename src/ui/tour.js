import Meta from '../rules-meta.js';
import Shed from '../engine.js';
import { $ } from './dom.js';
import { FAST, applyCB, applyFelt, applySkill, save, store } from './state.js';
import { allCards } from './cards.js';
import { render } from './render.js';
import { afterAction, cpuStep, newGame } from './flow.js';
import { prof, unlock } from './profile.js';
import { hideModal } from './sheets.js';

import { humanPlay, revealBlind } from './input.js';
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
  const b = $('#capNext');
  b.textContent = 'Next';
  b.disabled = true;
  b.classList.remove('hidden');
}

// Disable immediately on tap. A second tap during movement cannot advance the next caption.
async function proceed(done = () => false) {
  const b = $('#capNext');
  const demo = store.demo;
  await sleep(350);
  if (done()) return;
  let pressed = false;
  demo.release = () => {
    pressed = true;
    b.disabled = true;
    demo.release = null;
  };
  b.disabled = false;
  try {
    while (!pressed && !done()) await sleep(40);
    chk();
  } finally {
    b.disabled = true;
    demo.release = null;
  }
}

async function explain(title, text) {
  capShow(title, text);
  await proceed();
}

async function setupHand(g) {
  const me = g.players[0];
  const tour = store.tour;
  tour.swaps = 'open';
  tour.focus = me.hand.map(c => c.id);
  render();
  await explain('Your nine cards', 'Empty your hand first, then play the three face-up cards. Finish with the three hidden underneath.');
  tour.focus = null;
  render();
  await explain('Take turns', 'Play the same rank or higher. Can’t play? Take the pile. Draw back to three while the deck lasts.');
  for (const [code, target, title, text] of [
    ['10D', '3S', 'Save your best cards', 'Before play, swap any of your three face-up cards with your hand. Save the 10 for later.'],
    ['AS', '4H', 'Keep the King', 'Keep the King and swap the Ace for the 4.']
  ]) {
    const id = idIn(me.hand, code);
    const dest = idIn(me.up, target);
    tour.glow = id;
    tour.exchange = {id, dest};
    render();
    capShow(title, text + ' Tap the highlighted hand card, then its partner, or tap Next to watch.');
    await proceed(() => tour.exchange.confirmed);
    store.ui.swapSel = null;
    tour.exchange = null;
    if (Shed.swap(g, 0, id, dest)) buzz('play');
    tour.glow = id;
    render();
    await sleep(750);
  }
  tour.glow = null;
  tour.lock = true;
  render();
  capShow('Lock in', 'Your 10, Ace and King are ready. Tap Lock in to start.');
  await proceed(() => !tour.lock);
  tour.lock = false;
  tour.swaps = 'locked';
  buzz('lock');
  capShow('Locked in', 'No more swaps this game. Play your hand, then the face-up cards, then flip blind.');
  render();
  await proceed();
  Shed.startPlay(g);
}

async function guide(title, text, id, demonstrate = false) {
  const tour = store.tour;
  tour.want = tour.glow = id;
  tour.free = id == null;
  tour.waiting = false;
  capShow(title, text);
  render();
  if (demonstrate) await sleep(550);
  else await proceed(() => tour.waiting || store.ui.busy);
  if (!tour.waiting && !store.ui.busy) {
    humanPlay([id ?? store.ui.sel[0] ?? store.game.players[0].hand[0].id]);
  }
  await until(() => tour.waiting);
  tour.want = tour.glow = null;
  tour.free = false;
  render();
  if (demonstrate) await proceed();
}

async function cpuMove(more = false) {
  await until(() => store.tour.waiting && store.game.turn !== 0);
  await sleep(450);
  store.tour.waiting = false;
  cpuStep();
  await until(() => store.tour.waiting);
  if (!more) await proceed();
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
  await proceed();
  async function playCards(pi, cards) {
    const result = Shed.play(g, pi, cards.map(c => c.id));
    if (!result.ok) throw new Error(result.err);
    afterAction(result);
    await sleep(650);
    await proceed();
  }
  async function flip() {
    const card = me.down[0];
    const before = g.lastEvent;
    revealBlind(card);
    await until(() => g.lastEvent !== before);
    if (g.lastEvent === before) throw new Error('Blind reveal did not finish');
    await proceed();
  }
  capShow('Three Queens', 'Select your hand Queen first. Tap each matching Queen to add or remove it. Tap the pile to play.');
  const queens = Shed.playPool(g, me);
  store.ui.sel = queens.map(c => c.id);
  render();
  await proceed();
  store.ui.sel = [];
  capShow('Four of a kind', 'Four Queens clear the pile. Four of any rank in a row do this. You go again.');
  await playCards(0, queens);
  capShow('Three face down', 'Check privately. Only playable cards go face up. Keep a failed flip and take the pile.');
  await flip();
  capShow('Try for another 6', 'Try before they play. Another 6 joins the play. Keep a miss privately.');
  await flip();
  capShow('The 5 stays with you', 'You missed, so keep just the 5. Your opponent plays a 7.');
  await playCards(1, [cpu.hand[0]]);
  capShow('Back to your hand', 'The 7 allows a 5. Play it before you turn over your last hidden card.');
  await playCards(0, me.hand);
  capShow('One card left', 'They play a 9. Your last blind card must match or beat it, or you take the pile.');
  await playCards(1, [cpu.hand[0]]);
  capShow('The final flip', 'Everyone sees your last card turn. Beat the 9 or take the pile.');
  await flip();
  await explain('Ace beats 9', 'Your Ace plays. No cards left in your hand, face up or face down.');
}

// The normal tutorial follows the saved rules. Build each example from real
// cards and check both moves against those rules, including custom powers.
async function formatLesson(g) {
  const [me, cpu] = g.players;
  const deck = allCards(g);
  const rules = g.rules;
  const tour = store.tour;
  tour.ending = true;
  tour.swaps = null;
  store.ui.busy = true;

  function deal(rank, final = false) {
    const rest = deck.slice();
    for (const c of rest) { delete c._slot; delete c._uslot; }
    function take(card) {
      if (!card) throw Error('Missing example for ' + rank);
      return rest.splice(rest.indexOf(card), 1)[0];
    }
    function choose(preferred, legal, fallback = '2') {
      const options = rest.filter(c => !Shed.effect(rules, c) && legal(c));
      for (const r of preferred) {
        const match = options.find(c => c.rank === r);
        if (match) return take(match);
      }
      return take(options[0] || rest.find(c => c.rank === fallback && legal(c)));
    }
    const card = take(rest.find(c => c.rank === rank));
    const effect = Shed.effect(rules, card);
    const high = ['reset','burn','transparent','stinger','joker'].includes(effect);
    const top = choose(high ? ['Q','J','9'] : ['6','5','3'], c => Shed.canPlayCard(rules, card, [c]));
    const under = choose(['5','6','3'], c => Shed.canPlayCard(rules, top, [c]));
    const again = ['burn','pickup','skip','reverse','again'].includes(effect);
    const after = ['burn','pickup'].includes(effect) ? [] : [under, top, card];
    const reply = final ? null : choose(again ? ['9','J','K'] : ['5','6','K','A'],
      c => Shed.canPlayCard(rules, c, after), effect === 'stinger' ? rank : '2');
    for (const p of g.players) {
      p.out = false;
      if (final && p === me) {
        p.hand = [];
        p.up = [];
        p.down = [card];
      } else {
        p.hand = p === me ? [card] : [];
        if (reply && p === (again ? me : cpu)) p.hand.push(reply);
        while (p.hand.length < 3) p.hand.push(rest.pop());
        p.up = rest.splice(-3);
        p.down = rest.splice(-3);
      }
      p.up.forEach((c,i) => { c._uslot = i; });
      p.down.forEach((c,i) => { c._slot = i; });
    }
    Object.assign(g, {pile:[under, top], draw:final ? [] : rest, burned:final ? rest : [], turn:0,
      phase:'play', openingRank:null, follow:null, dir:1, lastEvent:null, lastBurn:null,
      finished:[], winner:null, loser:null});
    store.ui.hold = null;
    tour.glow = card.id;
    render();
    return {card, top, effect, reply};
  }

  async function play(card) {
    tour.glow = null;
    const result = Shed.play(g, g.turn, [card.id]);
    if (!result.ok) throw Error(result.err);
    afterAction(result);
    await sleep(result.event.burned || result.event.forced ? 2300 : Shed.effect(rules, card) === 'transparent' ? 2500 : 950);
  }

  for (const rank of Shed.actionRanks(rules)) {
    const {card, top, effect, reply} = deal(rank);
    const value = reply.rank + ({H:'♥', D:'♦', C:'♣', S:'♠'}[reply.suit] || '');
    const reason = {
      reset: 'The pile stays. They can play any card now.',
      burn: 'The pile burns. You start a fresh pile.',
      lower: 'They must match the 7 or go lower. A 10 cannot burn it.',
      transparent: 'Your card is invisible. The ' + top.rank + ' underneath still counts.',
      skip: 'They miss a turn. You play again.',
      reverse: 'Play reverses. With two players, you go again.',
      again: 'You get another turn.',
      pickup: 'They take the whole pile. You lead again.',
      stinger: 'They match your stinger. A 2 or 10 would not work.',
      redNext: 'They need a red card or an invisible card.',
      blackNext: 'They need a black card or an invisible card.',
      joker: 'They need another Joker or at least one red card. Matching black cards can join it.'
    }[effect];
    const title = rank + ' on ' + top.rank;
    await explain(title, Meta.effectText(rules, rank));
    capShow(title, reason);
    await play(card);
    capShow((g.turn === 0 ? 'You play ' : 'They play ') + value, reason);
    await play(reply);
    await proceed();
  }
  const {card, top} = deal('2', true);
  await explain('Blind cards', 'Your hand and face-up cards are gone. If your hidden card cannot play, take the pile.');
  await explain('The final flip', 'A ' + top.rank + ' is showing. Watch your hidden 2 reset the pile and win the game.');
  tour.glow = null;
  revealBlind(card);
  await until(() => g.phase === 'over');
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
  const snap = JSON.stringify(store.settings);
  let finished = false;
  try {
    // newGame supplies the tutorial rules. Never persist temporary settings on interruption.
    $('#app').classList.add('walk');
    theme.content = '#10503a';
    hideModal();
    newGame({ tour: true });
    capShow('First out wins', 'Get rid of all your cards. You each get three face down, three face up and a private hand of three.');
    await until(() => store.tour && store.tour.ready, 15000);
    await proceed();
    store.tour.manual = true;
    const mine = () => store.game.players[0].hand;

    // The opening has a fixed draw order. The ending is a separate example.

    const g0 = store.game;
    await setupHand(g0);
    if (!Meta.isStandard(g0.rules)) {
      await formatLesson(g0);
    } else {
    const cid = code => allCards(g0).find(c => c.rank + c.suit === code).id;
    store.tour.cpu = ['7C','8D','QD','3C'].map(code => ({id:cid(code)})).concat({pickup:true}, {id:cid('9D')});
    const play = (code, title, text, demo) => guide(title, text, idIn(mine(), code), demo);
    await play('3S', '1 of 5 · You start', 'Lowest card starts, ignoring action cards (2, 7, 8 and 10). Tap your 3.');
    capShow('Match or beat it', 'You draw back to three while the deck lasts. They must match your 3 or play higher.');
    await cpuMove();
    await play('4H', '2 of 5 · Seven goes low', 'Match the 7 or play lower. A 2 resets, but a 10 can’t burn a 7. Try your 4.');
    capShow('Eight skips you', 'Their 8 skips your turn. With two players, they go twice in a row.');
    await cpuMove(true);
    await cpuMove();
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
    await guide('Your turn again', store.settings.oneTap ? 'Tap any card to start again.' : 'Tap each card you want, then tap the pile or Play.', null);
    await finishExample(g0);
    }
    capShow('You’re out!', 'You played every card. The last player holding cards is the Shiphead.');
    $('#capNext').textContent = 'Finish';
    await proceed();
    finished = true;
  } catch (e) {
    if (e !== ABORT) console.error(e);
  } finally {
    const felt = !!store.tour;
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
