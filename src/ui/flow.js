import { skipCue } from './skip-cue.mjs';
import { soloChoice } from './solo-choice.mjs';
import { cpuNames } from './solo67.mjs';
import { dealTiming, stopFlight } from './card-motion.js';
import { backupSoon } from './saveprogress.js';
import { trackStart } from './feedback.js';
import Shed from '../engine.js';
import { $, cardsEl, table } from './dom.js';
import { applyCB, applyFelt, applySkill, label, later, ordinal, save, store, who } from './state.js';
import { SFX } from './audio.js';
import { allCards, buildCard } from './cards.js';
import { hint, render, setMsg } from './render.js';
import { shake } from './input.js';
import { trackEvent } from './profile.js';
import { checkpointDaily, savedDaily, dailyTried, hashSeed, markDailyTry } from './daily.js';
import { burnAway, fxForEvent, fxOn } from './fx.js';
import { rigTour } from './tour.js';
import { chatReset, chatSync, reactTo } from './chat.js';
import { hideWelcome } from './welcome.js';
import { hideTableRules, ruleHint, startReminder, showTableRules } from './tablerules.js';
import { hideModal, showOver } from './sheets.js';
import { finalFlip, isFinalFlip } from './reveal.js';
import { rememberPlay } from './last-card.js';

export function returnToLobby() {
  if (!store.game?.meta?.lobby) trackStart(null, store.game);
  newGame({ lobby: true });
}

// ---------- new game: blank felt, then the deck, then the deal ----------
function newGame(o) {
  o = o && o.type ? {} : o || {};
  hideTableRules(true);
  hideWelcome(true);
  store.gen++;
  if (pend) {
    clearTimeout(pend.t);
    pend = null;
  }
  store.tour = null;
  $('#offer').classList.add('hidden');
  chatReset();
  let rules, n, seed;
  if (!o.remote) { if (store.remote && store.remote.over) store.remote.over(); store.remote = null; }
  if (o.remote) {
    rules = o.remote.game.rules;
    n = o.remote.game.players.length;
  } else if (o.tour) {
    rules = Shed.makeRuleset(store.settings);
    n = 2;
  } else if (o.daily) {
    // the standard set (6 Dec ruling): 2 resets, 7 lower, 8 skip a go, 10 burns, four of a kind burns, face-down follow-up
    rules = Shed.makeRuleset({
      sevensLower: true,
      skipOn: true,
      skipRank: '8',
      fourBurns: true,
      blindFollow: true
    });
    n = 2;
    seed = hashSeed('mouse-shed-' + o.daily);
  } else {
    rules = Shed.makeRuleset(store.settings);
    n = Math.min(5, Math.max(2, store.settings.players | 0 || 2));
  }
  const lv = o.daily || o.tour ? ['normal'] : store.settings.cpu.slice(0, n - 1);
  const resume = savedDaily(o.daily);
  const prevGame = store.game;
  store.game = o.remote ? o.remote.game : Shed.newGame({
    rules,
    players: n,
    seed,
    humans: [true].concat(Array(n - 1).fill(false)),
    names: ['You', ...cpuNames.slice(0, n - 1)]
  });
  store.game.meta = {
    lobby: !!o.lobby,
    tour: !!o.tour,
    daily: o.daily || null,
    // only the first go at today's deal counts; any replay is practice (8 Dec, agreed 6 Dec)
    counted: !!o.daily && !dailyTried(o.daily),
    picked: 0,
    keys: lv.map(k => 'cpu-' + k),
    online: !!o.remote
  };
  if (resume) store.game = resume;
  if (!o.lobby && !resume) trackStart(store.game, prevGame?.meta?.lobby ? null : prevGame); // anonymous play counts (8 Dec): a new deal, and a quit if the last game was unfinished
  if (o.daily) {
    if (store.game.meta.counted && !resume) {
      store.game.meta.owner = store.P.cur;
      checkpointDaily(store.game);
      markDailyTry(o.daily);
      save();
      backupSoon();
    }
    hideWelcome();
  } // the daily has fixed rules: its card says so, as every game's does (Matt, 12 Dec)
  chatSync();
  if (!o.remote) applySkill();
  if (o.tour) rigTour(store.game);
  store.game.dealOrder = [];
  for (let k = 0; k < 9; k++) store.game.players.forEach(p => {
    const seq = p.down.concat(p.up, p.hand);
    if (seq[k]) store.game.dealOrder.push(seq[k].id);
  });
  Object.values(store.els).forEach(stopFlight);
  cardsEl.innerHTML = '';
  store.els = {};
  document.querySelectorAll('.lbl.cpu').forEach(e => e.remove());
  store.game.players.slice(1).forEach(p => {
    const actions = store.game.online && store.game.seats?.[p.id] && !store.game.bots?.includes(p.id);
    const d = document.createElement(actions ? 'button' : 'div');
    d.className = 'lbl cpu' + (n > 2 ? ' c' : '');
    d.id = 'lblP' + p.id;
    if (actions) {
      d.classList.add('playerActions');
      d.setAttribute('aria-label', 'Report or block ' + p.name);
    }
    d.innerHTML = '<span class="av"></span><span class="nm"></span><span class="ct"></span>';
    table.appendChild(d);
  });
  allCards(store.game).forEach(c => {
    const el = buildCard(c);
    store.els[c.id] = el;
    cardsEl.appendChild(el);
  });
  store.ui = {
    sel: [],
    swapSel: null,
    reveal: null,
    busy: true,
    intro: 'blank',
    hideui: true,
    hold: null,
    drag: null,
    pd: null,
    suppress: false
  };
  applyFelt();
  applyCB();
  hideModal();
  setMsg('');
  render();
  // The home screen needs a table backdrop, without a phantom match, deal sounds or timers.
  if (o.lobby) {
    Object.assign(store.ui, {intro: null, busy: false, hideui: false});
    render();
    return;
  }
  if (resume) {
    Object.assign(store.ui, {intro: null, hideui: false});
    for (const el of Object.values(store.els)) el.classList.remove('nt');
    return advance();
  }
  void cardsEl.offsetWidth;
  const timing = dealTiming(n);
  const animate = timing.duration > 0 && store.game.phase === 'swap';
  const opening = o.tour ? 1100 : 90;
  if (animate) later(() => {
    // Drop the pack as a unit before peeling the first card off the top.
    for (const el of Object.values(store.els)) el.classList.remove('nt');
    store.ui.intro = 'deck';
    render();
  }, opening);
  later(() => {
    const order = new Map(store.game.dealOrder.map((id,i) => [id,i]));
    if (animate) store.ui.deal = { ...timing, order };
    store.ui.intro = null;
    render();
    startReminder();
    const game = store.game, generation = store.gen;
    const span = animate ? (order.size-1)*timing.interval + timing.duration : 0;
    if (animate) {
      // Match the audible card flick to release, even in fast mode.
      for (const i of order.values()) setTimeout(() => {
        if (store.gen === generation && store.game === game && store.ui.deal) SFX.deal();
      }, i*timing.interval + Math.round(timing.duration*.12));
    }
    // Motion durations already include the speed setting.
    setTimeout(() => {
      if (store.gen !== generation) return;
      store.ui.deal = null;
      for (const el of Object.values(store.els)) {
        stopFlight(el);
        el.classList.remove('nt');
      }
      store.ui.hideui = false;
      store.ui.busy = false;
      if (store.tour) {
        const g = store.game;
        g.phase = 'swap';
        g.turn = 0;
        Shed.sortHand(g.rules, g.players[0].hand);
        store.tour.ready = true;
        render();
        return;
      }
      if (!skipCue(store.game)) showTableRules();
      if (store.remote) return store.remote.afterDeal();
      hint('Swaps end when you lock in');
      render();
    }, span + (animate ? 85 : 0));
  }, animate ? opening + 380 : 0);
}

// ---------- layout ----------

// ---------- flow ----------
const stingerNote = k => (k ? ' (' + (k > 1 ? k + ' stingers' : 'the stinger') + ' burned)' : '');

function describe(ev) {
  const n = who(ev.pi);
  if (ev.hidden && ev.pi!==0) return n + (ev.type==='blind'?' picked up the pile':' kept a card');
  let t;
  if (ev.type === 'pickup') return n + (ev.count ? ' picked up ' + ev.count + ' card' + (ev.count > 1 ? 's' : '') : ' picked up nothing') + stingerNote(ev.stingers);
  if (ev.type === 'follow') {
    if (ev.done) return n + ' stopped there';
    const c = label(ev.card);
    if (!ev.matched) return n + ' turned ' + c + '. No match, it goes in ' + (ev.pi === 0 ? 'your' : 'their') + ' hand';
    t = n + ' turned ' + c + '. It matched';
  } else if (ev.type === 'blind') {
    const c = label(ev.cards[0]);
    if (!ev.success) return n + ' flipped ' + c + ' and had to pick up ' + ev.picked + stingerNote(ev.stingers);
    t = n + ' flipped ' + c;
  } else {
    const c = ev.cards;
    t = n + ' played ' + (c.length > 1 ? c.length + ' × ' : '') + c[0].rank;
    if (c.length > 1 && c.some(card => Shed.RED[card.suit]) && c.some(card => !Shed.RED[card.suit])) {
      t += ' (' + c.map(card => ({ H:'♥', D:'♦', C:'♣', S:'♠' })[card.suit]).join(' ') + ')';
    }
  }
  if (ev.burned) t += ' and burned the pile' + (fourOfAKindBurn(ev) ? ' (4 of a kind)' : '');
  if (ev.forced) t += '. ' + who(ev.forced.pi) + ' must pick up ' + ev.forced.count + stingerNote(ev.forced.stingers);
  if (ev.skipped != null) t += '. ' + (ev.skippedAll || [ev.skipped]).map(who).join(' and ') + (ev.skipped === 0 || ev.skippedAll?.length > 1 ? ' are skipped' : ' is skipped');
  if (ev.reversed) t += '. Direction reversed';
  if (ev.again && !ev.reversed) t += '. Plays again';
  if (ev.reversed && ev.again) t += ' and plays again';
  return t;
}

function outNote(r) {
  return r.out ? ' (' + who(r.event.pi) + (r.event.pi === 0 ? ' are out, ' : ' is out, ') + ordinal(store.game.finished.indexOf(r.event.pi) + 1) + ')' : '';
}

// a burn by four of a kind (not by a 10): say so, so people see why the pile went
function fourOfAKindBurn(ev) {
  const c = ev.cards ? ev.cards[ev.cards.length - 1] : ev.card;
  return !!(ev.burned && c && store.game && Shed.effect(store.game.rules, c) !== 'burn');
}

function flashLabel(ev) {
  if (!fxOn() && ev.type === 'follow' && ev.matched === false && !ev.hidden) return 'NO MATCH 😂';
  if (ev.burned) return fourOfAKindBurn(ev) ? '4 OF A KIND' : 'BURN';
  if (ev.stung) return fxOn() ? '' : 'STUNG'; // with effects on, STUNG bursts into flame over the pile instead
  if (ev.forced) return 'PICK UP!';
  if (ev.skipped != null) return ev.skipped === 0 ? 'YOU SKIP' : 'SKIP';
  if (ev.reversed) return 'REVERSE';
  if (ev.again) return 'AGAIN';
  const c = ev.cards && ev.cards[ev.cards.length - 1];
  if (c && ev.type !== 'pickup' && Shed.effect(store.game.rules, c) === 'reset') return 'RESET';
  if (isSting(ev)) return fxOn() ? '' : 'STINGER'; // with effects on, the card itself smoulders instead
  return '';
}

function isSting(ev) {
  const last = ev.cards && ev.cards[ev.cards.length - 1];
  return !!last && ev.type !== 'pickup' && (ev.type !== 'blind' || ev.success) && Shed.effect(store.game.rules, last) === 'stinger';
}

// Wait for the actual trips, including the stagger on large pickups. Infinite
// card decorations and lingering particle effects never block a turn.
function settlePile(game) {
  const ui = store.ui;
  const lock = ui.clearing;
  const current = () => lock && game === store.game && ui === store.ui && ui.clearing === lock;
  if (!current()) return;
  const trips = (cardsEl.getAnimations?.({subtree:true}) || []).filter(a =>
    a.id === 'pickup' || (a.transitionProperty === 'translate' && a.effect?.target?.classList.contains('card')));
  const finish = () => {
    if (!current()) return;
    ui.clearing = false;
    const resume = ui.resumeSnapshot;
    ui.resumeSnapshot = null;
    if (resume) resume(); else advance();
  };
  if (!trips.length) return finish();
  // A cancelled animation (resize, changed motion, suspension) is also settled.
  const fallback = setTimeout(() => {
    if (!current()) return;
    // If a browser has paused the timeline, land the cards before unlocking.
    for (const trip of trips) {
      if (trip.playState !== 'idle' && trip.playState !== 'finished') trip.finish();
    }
    finish();
  }, Math.max(...trips.map(a => a.effect.getComputedTiming().endTime)) + 250);
  Promise.allSettled(trips.map(a => a.finished)).then(() => {
    clearTimeout(fallback);
    finish();
  });
}

export function clearsPile(ev) {
  return !!(ev.burned || ev.forced || ev.type === 'pickup' || ev.type === 'blind' && !ev.success ||
    ev.type === 'follow' && !ev.matched && !ev.done);
}

function afterAction(r) {
  const g = store.game;
  if (!r.ok) {
    console.warn('action failed', r);
    store.ui.busy = false;
    render();
    return;
  }
  const ev = r.event,
    mine = ev.pi === 0;
  // Decline a solo CPU's optional blind guess before handing off a skip.
  // Keep the card event for motion and history, with the engine's resolved seats.
  if (!store.remote && !store.tour && !g.players[ev.pi].human && g.follow?.pi === ev.pi &&
      g.players.filter(p=>!p.out).length >= 3 && Shed.effect(g.rules,g.follow.last)==='skip') {
    const closed = Shed.followDone(g,ev.pi);
    if (closed.ok) {
      delete ev.open;
      ev.skipped = closed.event.skipped;
      ev.skippedAll = closed.event.skippedAll;
      g.lastEvent = ev;
    }
  }
  rememberPlay(g, ev);
  // the last card of the last two players: this play runs in slow motion, then a breath before anything else
  const slow = g.phase==='over' && store.ui.beat === ev.pi && fxOn();
  // slow motion is theatre only: it must not hold the online game, so updates and other players' moves keep coming in (Matt, 12 Dec)
  if (store.remote && !slow) store.remote.busy = true;
  if (store.remote && g.phase === 'play' && (g.follow || ev.type === 'play' && !ev.burned && !ev.forced)) {
    store.remote.busy = false;
    store.ui.busy = !Shed.canAct(g, 0);
  }
  const clearing = !store.tour && g.phase === 'play' && clearsPile(ev);
  if (clearing) {
    // A blind follow can beat an already scheduled CPU play.
    if (pend) { clearTimeout(pend.t); pend = null; }
    store.ui.clearing = {};
    store.ui.busy = true;
    if (store.remote) store.remote.busy = true;
  }
  if (slow) {
    table.classList.add('slowmo');
    later(() => table.classList.remove('slowmo'), 1800);
  }
  const skip = skipCue(g);
  if (mine || skip) { hideWelcome(!!skip); hideTableRules(!!skip); }
  const _t = describe(ev) + outNote(r);
  const matchOnly = skip && g.follow?.pi === 0;
  const add = skip && ev.pi === 0 && g.turn !== 0 && Shed.playPool(g, g.players[0]).find(c => Shed.canAdd(g, 0, c));
  setMsg(matchOnly ? 'Only another ' + g.follow.rank + ' can join from face down' :
    add ? 'You can still add another ' + add.rank : _t);
  (store.ui.log = store.ui.log || []).push(_t);
  if (store.ui.log.length > 12) store.ui.log.shift();
  const pickedByMe = ev.forced && ev.forced.pi === 0 || ev.type === 'pickup' && mine || ev.type === 'blind' && !ev.success && mine;
  // the daily deal ranks on cards you picked up, so count them
  if (store.game && store.game.meta && store.game.meta.daily) {
    const took = ev.forced && ev.forced.pi === 0 ? ev.forced.count : mine && ev.type === 'pickup' ? ev.count : mine && ev.type === 'blind' && !ev.success ? ev.picked : mine && ev.type === 'follow' && !ev.matched && !ev.done ? 1 : 0;
    store.game.meta.picked = (store.game.meta.picked || 0) + (took || 0);
  }
  if (ev.burned) SFX.burn(ev);else if (ev.forced || ev.type === 'pickup' || ev.type === 'blind' && !ev.success || ev.type === 'follow' && !ev.matched && !ev.done) SFX.pick(pickedByMe || ev.type === 'follow' && mine);else if (!(ev.type === 'follow' && ev.done)) SFX.play(mine);
  if (ev.skipped != null) setTimeout(SFX.skip, 150);
  if (isSting(ev)) setTimeout(SFX.lock, 120);
  if ((ev.again || ev.reversed) && !ev.burned) setTimeout(SFX.again, 150);
  fxForEvent(ev);
  ruleHint(ev);
  trackEvent(ev);
  checkpointDaily(g);
  reactTo(ev);
  let delay = 600;
  // The persistent turn line and seat markers leave the played rank visible.
  const fl = skip ? '' : flashLabel(ev);
  if (fl) {
    const f = $('#flash');
    f.textContent = fl;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }
  if (ev.burned && g.lastBurn) {
    const bl = g.lastBurn.slice();
    bl.forEach(c => {
      if (store.els[c.id]) store.els[c.id].classList.add('burning');
    });
    store.ui.hold = bl;
    render();
    // the fireball lands, the pile chars, then it crumbles to ash on its way to the burn pile before play moves on
    delay = 1250;
    later(() => {
      if (store.game !== g || store.ui.hold !== bl) return;
      store.ui.hold = null;
      bl.forEach(c => {
        const el = store.els[c.id];
        if (el) {
          el.classList.remove('burning');
          if (fxOn()) el.classList.add('ashing');
        }
      });
      burnAway();
      render();
      if (clearing) settlePile(g);
      later(() => bl.forEach(c => store.els[c.id] && store.els[c.id].classList.remove('ashing')), 700);
    }, clearHold(620));
  } else if (ev.forced) {
    const held = ev.forced.cards.slice();
    store.ui.hold = held;
    render();
    ev.forced.cards.forEach(c => shake(c.id));
    delay = pickPause(ev.forced.count, 1900);
    later(() => {
      if (store.game !== g || store.ui.hold !== held) return;
      store.ui.hold = null;
      render();
      if (clearing) settlePile(g);
    }, clearHold(1100));
  } else {
    render();
    // a pick-up holds the table long enough to read who took how many; a big one waits for the whole OUCH
    const n = ev.type === 'pickup' ? ev.count : ev.type === 'blind' && !ev.success ? ev.picked : ev.type === 'follow' && !ev.matched && !ev.done ? 1 : 0;
    if (n) delay = pickPause(n, 1300);
    // an invisible card shows itself, then the card beneath, then itself again before the next move
    else if (lastIs(ev, 'transparent') && fxOn()) delay = 2400;
  }
  if (clearing) {
    if (!store.ui.hold) settlePile(g);
    return;
  }
  if (!store.tour && g.phase==='play') return advance();
  // The narrated finish controls the next move and never records a match result.
  if (store.tour?.ending) return;
  if (slow) delay += 1100;
  // a CPU's move: shorter pause at busy tables, and a tap on the table can hurry it along
  if (!mine && !store.remote) {
    // a face-down follow-up try is quick: everyone is waiting on it
    if (ev.type === 'follow') delay = ev.matched ? 650 : Math.min(delay, 1100);
    else if (g.players.length > 2) delay = Math.round(delay * .85);
    return schedule(advance, delay, false, slow);
  }
  // your own move: the effect still plays out in full, but if the go comes straight back to you (a burn, a skip, go again)
  // your next tap cuts the wait and counts at once (CLAUDE.md law: taps on your cards are never dropped)
  schedule(advance, delay, true, slow);
}

const clearHold = ms => !fxOn() ? 0 : store.settings.motion === 'fast' ? Math.round(ms * .6) : ms;
const pickPause = (n, base) => (n >= 10 ? 2600 : n > 1 ? base : Math.min(base, 1100));
const lastIs = (ev, e) => { const c = ev.cards && ev.cards[ev.cards.length - 1]; return !!c && ev.type !== 'pickup' && (ev.type !== 'blind' || ev.success) && Shed.effect(store.game.rules, c) === e; };

// The next CPU step waits here so a tap on the table can run it straight away.
let pend = null;
// locked: a last-card moment (heartbeat, slow motion). A tap can't fast-forward it, so the drama plays out the same for
// everyone. A blocked tap is never saved for a later turn.
function schedule(fn, ms, own, locked) {
  if (pend) clearTimeout(pend.t);
  const p = { fn, own: !!own, locked: !!locked };
  p.t = later(() => {
    if (pend === p) pend = null;
    fn();
  }, ms);
  pend = p;
}
const dramaLocked = () => !!(store.ui.big || pend && pend.locked);
function hurry() {
  if (store.ui.clearing || !pend || pend.locked || store.tour || store.remote && !pend.own) return false;
  const p = pend;
  pend = null;
  clearTimeout(p.t);
  p.fn();
  return true;
}

// A tap on your own cards while your last move is still playing out: if the go is yours again, run the wait now.
function hurryOwn() {
  const g = store.game;
  if (!pend || !pend.own || !g || g.phase !== 'play' || g.turn !== 0 || g.players[0].out) return false;
  return hurry();
}

// In another tab or app switcher, the page title shows it's your go until you look again.
const BASE_TITLE = document.title;
function flagTurn() {
  if (!document.hidden) return;
  document.title = '● Your go · ' + BASE_TITLE;
  const back = () => { if (!document.hidden) { document.title = BASE_TITLE; document.removeEventListener('visibilitychange', back); } };
  document.addEventListener('visibilitychange', back);
}

function advance() {
  if (store.ui.clearing) return;
  const g = store.game;
  store.ui.sel = [];
  if (store.remote) {
    store.remote.busy = false;
    if (g.phase === 'over') {
      if (g.pending && g.unconfirmed) { store.ui.busy = true; render(); return; }
      store.remote.over();
      store.ui.busy = false;
      render();
      if (store.remote.overShown) return;
      store.remote.overShown = true;
      return showOver();
    }
    store.ui.busy = g.phase === 'swap' ? !!g.players[0].ready : !Shed.canAct(g, 0);
    render();
    if (store.ui.busy && store.remote.pollNow) store.remote.pollNow(); // their go: look for their move straight away
    if (g.phase === 'play' && (skipCue(g)?.turn ?? g.turn) === 0 && !g.players[0].out) { SFX.turn(); flagTurn(); }
    return;
  }
  if (store.tour && store.tour.manual && g.phase === 'play') {
    store.tour.waiting = true;
    if (!g.players[g.turn].human) {
      store.ui.busy = true;
      render();
      return;
    }
  }
  if (g.phase === 'over') {
    store.ui.busy = false;
    render();
    return showOver();
  }
  if (g.phase === 'swap') {
    store.ui.busy = false;
    render();
    return;
  }
  // The next CPU is already eligible while a human can still race a blind match.
  const racing = g.follow && g.players[g.turn].human ? g.players.findIndex((p,i)=>!p.human && Shed.canAct(g,i)) : -1;
  if (!g.players[g.turn].human || racing>=0) {
    store.ui.busy = !Shed.canAct(g,0);
    render();
    // three or more players means more CPUs to wait for, so each one thinks a little quicker
    const busy = g.players.length > 2;
    // its last card on the line: let the heartbeat run a little before it plays
    const onLine = store.ui.beat === g.turn && fxOn();
    const showSkip = busy && g.lastEvent?.skipped != null;
    schedule(cpuStep, (showSkip ? 1250 : g.players[0].out ? 350 : busy ? 450 : 750) + Math.random() * (busy ? 250 : 350), false, onLine);
  } else {
    store.ui.busy = false;
    render();
    if (g.phase === 'play' && !g.players[0].out) SFX.turn();
  }
}

function cpuStep() {
  if (store.ui.clearing) return;
  const g = store.game,
    pi = g.follow && g.players[g.turn].human ? g.players.findIndex((p,i)=>!p.human && Shed.canAct(g,i)) : g.turn;
  if (pi<0 || g.phase !== 'play' || g.players[pi].human || store.ui.big || store.ui.reveal!=null) return;
  if (store.tour && store.tour.cpu.length) {
    const m = store.tour.cpu.shift();
    return afterAction(m.pickup ? Shed.pickUp(g, pi) : Shed.play(g, pi, [m.id]));
  }
  const d = soloChoice(g, pi, Shed.cpuChoose(g, pi), Shed);
  if (d.kind === 'blind') {
    if (isFinalFlip(g, pi, d.id)) return finalFlip(d.id, (!g.follow || g.follow.pi!==pi || g.follow.rank===g.players[pi].down[0].rank) && Shed.canPlayCard(g.rules, g.players[pi].down[0], g.pile), render, () => afterAction(Shed.playBlind(g, pi, d.id)));
    return afterAction(Shed.playBlind(g,pi,d.id));
  }
  afterAction(d.kind === 'pickup' ? Shed.pickUp(g, pi) : d.kind === 'done' ? Shed.followDone(g, pi) : Shed.play(g, pi, d.ids));
}

// ---------- input: tap and drag ----------

export { dramaLocked, advance, afterAction, cpuStep, hurry, hurryOwn, isSting, newGame };
