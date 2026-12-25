import { lockStamp } from './lockstamp.js';
import { checkpointDaily } from './daily.js';
import Shed from '../engine.js';
import { $, table } from './dom.js';
import { later, store, who } from './state.js';
import { countRules, hideTableRules } from './tablerules.js';
import { SFX, buzz } from './audio.js';
import { findCard } from './cards.js';
import { hint, humanLegal, render, setMsg } from './render.js';
import { advance, afterAction, hurry, hurryOwn } from './flow.js';
import { finalFlip, isFinalFlip } from './reveal.js';

// Both the lesson and live solo game use this reveal and event sequence.
export function revealBlind(c) {
  const g = store.game, id = c.id;
  store.ui.busy = true;
  if (isFinalFlip(g, 0, id)) return finalFlip(id, (!g.follow || g.follow.pi!==0 || g.follow.rank===c.rank) && Shed.canPlayCard(g.rules, c, g.pile), render, () => afterAction(Shed.playBlind(g, 0, id)));
  store.ui.reveal = id;
  render();
  return later(() => {
    store.ui.reveal = null;
    afterAction(Shed.playBlind(g, 0, id));
  }, store.tour ? 950 : 180);
}

// ---------- input: tap and drag ----------
function humanTap(id) {
  if (store.ui.clearing) return;
  const pair = store.tour?.exchange;
  if (pair) {
    if (store.demo?.paused || store.demo?.abort) return;
    if (id === pair.id) store.ui.swapSel = id;
    else if (id === pair.dest && store.ui.swapSel === pair.id) pair.confirmed = true;
    else return shake(id);
    return render();
  }
  const game = store.game;
  if (game?.pending && store.remote?.turning && !store.ui.big) return store.remote.tryNext(id);
  if (!store.tour && (store.ui.big || store.ui.reveal != null)) return;
  if (game?.phase === 'play' && !store.tour && !store.ui.intro) {
    const card = findCard(id);
    if (Shed.canAdd(game, 0, card)) {
      store.ui.busy = false;
      return humanPlay([id]);
    }
    if (game.pending || card?.hidden && game.players[0].hand.includes(card)) return;
    if (game.follow && game.follow.pi !== 0 && Shed.canAct(game, 0)) store.ui.busy = false;
  }
  if (store.ui.busy && !store.tour) hurryOwn();
  if (!store.game || store.ui.busy || store.ui.intro || (store.tour && store.tour.want == null && !store.tour.free)) return;
  const g = store.game,
    me = g.players[0],
    c = findCard(id);
  if (!c) return;
  // walkthrough: only the glowing card takes a tap for this step
  if (store.tour && store.tour.want != null && +id !== store.tour.want) {
    shake(id);
    hint('Try the card outlined in gold');
    return;
  }
  if (g.phase === 'swap') {
    if (!store.tour) hideTableRules();
    if (me.ready || store.ui.locked || (!me.hand.includes(c) && !me.up.includes(c))) return;
    const first = store.ui.swapSel;
    const other = me.hand.includes(c) ? me.up : me.hand;
    if (!other.some(card => card.id === first)) {
      store.ui.swapSel = first === id ? null : id;
    } else {
      const [hand, up] = me.hand.includes(c) ? [id, first] : [first, id];
      if (Shed.swap(g, 0, hand, up)) {
        buzz('play');
        if (store.remote) store.remote.send({ type: 'swap', hand, up });
      }
      store.ui.swapSel = null;
      Shed.sortHand(g.rules, me.hand);
      checkpointDaily(g);
    }
    return render();
  }
  if (!Shed.canAct(g, 0)) return;
  // cards picked: a tap on the pile plays them
  if (store.ui.sel.length && g.pile.includes(c)) return humanPlay();
  const z = Shed.zone(g, me);
  if (z === 'down' && me.down.includes(c)) {
    if (store.remote) return store.remote.blind(id);
    return revealBlind(c);
  }
  if (!Shed.playPool(g, me).includes(c)) return;
  const blocked = !humanLegal(c);
  const taking = blocked && !store.tour && z === 'up' && me.up.includes(c) && g.pile.length && !g.openingRank && !Shed.canAnyPlay(g,0);
  if (taking && !me.up.some(o => o !== c && o.rank === c.rank && !humanLegal(o))) return humanPlay([id]);
  if (blocked && !taking) {
    shake(id);
    SFX.bad();
    const top = Shed.effectiveTop(g.rules, g.pile);
    hint(store.tour ? 'Try the card outlined in gold' : "Can't play " + c.rank + ' on ' + (top ? top.rank : 'that'));
    return;
  }
  buzz('tick');
  // Pairs (Matt, 11 Dec): the first tap lifts every card of that rank. Tap a lifted card to keep it back, or tap a kept
  // card to add it again. Play sends whatever is lifted, so you can play 1, 2, 3 or all of a rank.
  const pool = taking ? me.up.filter(o => !humanLegal(o)) : Shed.legalGroups(g, 0).flat();
  const sel = store.ui.sel;
  if (sel.length && sel.includes(id)) {
    if (sel.length === 1 && !pool.some(o => o.id !== id && o.rank === c.rank)) return humanPlay(null, 'repeat');
    // Keeping a hand card back also keeps every face-up card back.
    const remaining = sel.filter(x => x !== id && (!me.hand.includes(c) || me.hand.includes(findCard(x))));
    if (!taking && remaining.length && !Shed.canPlayGroup(g.rules, remaining.map(x => findCard(x)), g.pile)) {
      hint('Keep at least one red card in the play');
      return;
    }
    store.ui.sel = remaining;
    if (!store.ui.sel.length) { render(); return; }
    hint('Kept one back. Play ' + store.ui.sel.length + ' ' + c.rank + (store.ui.sel.length > 1 ? 's' : ''));
    render();
    return;
  }
  if (sel.length && pool.includes(findCard(sel[0])) && findCard(sel[0]).rank === c.rank) {
    store.ui.sel = me.up.includes(c) ? [...new Set([...me.hand.map(h => h.id), ...sel, id])] : sel.concat(id);
    hint('Play ' + store.ui.sel.length + ' ' + c.rank + 's');
    render();
    return;
  }
  const twins = pool.filter(o => o.id !== id && o.rank === c.rank);
  if (store.settings.oneTap && !twins.length) {
    store.ui.sel = [];
    return humanPlay([id]);
  }
  store.ui.sel = [id].concat(twins.map(o => o.id));
  store.ui.one = id;
  if (twins.length) hint('Tap a card to keep it back. Play sends the rest.');
  render();
}

// Persist across games. If storage is unavailable, remember for this session.
const tipKey = 'ms.doubleTapTip';
let tipState = null;
function recordPlay(method) {
  if (!method || store.tour || store.settings.oneTap) return;
  try { tipState = localStorage.getItem(tipKey) || tipState; } catch { /* private browsing */ }
  if (tipState === 'done') return;
  if (method === 'repeat') tipState = 'done';
  else if (tipState === 'once') {
    store.ui.playTip = true;
    tipState = 'done';
  } else tipState = 'once';
  try { localStorage.setItem(tipKey, tipState); } catch { /* session only */ }
}
$('#tipDone').onclick = () => {
  store.ui.playTip = false;
  $('#playTip').classList.add('hidden');
};

function humanPlay(ids, method) {
  if (store.ui.clearing) return;
  ids = ids || store.ui.sel.slice();
  if (store.ui.busy && !store.tour) hurryOwn();
  if (!ids.length || store.ui.busy) return;
  if (store.game.pending && !Shed.canAdd(store.game, 0, findCard(ids[0]))) return;
  const me = store.game.players[0];
  // Recheck at dispatch too. A selection or drag can span a remote turn change.
  if (Shed.zone(store.game,me) === 'up' && Shed.canAnyPlay(store.game,0) &&
      !Shed.canAdd(store.game,0,findCard(ids[0])) &&
      !Shed.legalGroups(store.game,0).some(group => ids.every(id => group.some(c => c.id === id)))) {
    store.ui.sel = [];
    return render();
  }
  if (me.up.some(c => ids.includes(c.id)) && me.hand.length) {
    const pool = Shed.playPool(store.game, me);
    if (!me.up.filter(c => ids.includes(c.id)).every(c => pool.includes(c))) return;
    ids = [...new Set([...me.hand.map(c => c.id), ...ids])];
  }
  store.ui.sel = [];
  store.ui.busy = true;
  // Only char the table after the server accepts a burn.
  if (store.remote && !store.game.pending && ((store.game.follow && store.game.follow.pi!==0) ||
      ids.some(id => Shed.effect(store.game.rules,findCard(id)) === 'burn'))) {
    return store.remote.contest({type:'play',ids},()=>{
      const result=Shed.play(store.game,0,ids);
      if(result.ok) recordPlay(method);
      return result;
    });
  }
  const r = Shed.play(store.game, 0, ids);
  if (r.ok) recordPlay(method);
  if (r.ok && store.remote) store.remote.send({ type: 'play', ids });
  afterAction(r);
}

function shake(id) {
  const e = store.els[id];
  if (!e) return;
  e.classList.remove('shake');
  void e.offsetWidth;
  e.classList.add('shake');
}

function tableXY(e) {
  const r = table.getBoundingClientRect();
  return {
    x: e.clientX - r.left,
    y: e.clientY - r.top
  };
}

function onDown(e, id) {
  if (store.ui.clearing) return;
  if (store.tour) return;
  const el = store.els[id];
  if (!el || !el.classList.contains('tap')) return;
  const g = store.game,
    me = g.players[0],
    c = findCard(id);
  if (!(me.hand.includes(c) || me.up.includes(c))) return; // face-down cards are tap only
  if (el.classList.contains('dim')) return;
  const p = tableXY(e);
  store.ui.pd = {
    id,
    sx: e.clientX,
    sy: e.clientY,
    x: p.x,
    y: p.y
  };
}

function endDrag(e, cancel) {
  const d = store.ui.drag;
  store.ui.pd = null;
  if (!d) {
    return;
  }
  store.ui.drag = null;
  store.ui.suppress = true;
  setTimeout(() => {
    store.ui.suppress = false;
  }, 60);
  if (!cancel && store.ui.busy && !store.tour) hurryOwn();
  if (cancel || !store.game || store.ui.busy) {
    render();
    return;
  }
  const g = store.game,
    me = g.players[0],
    L = store.lastL,
    id = d.id,
    c = findCard(id);
  if (g.phase === 'swap') {
    const toUp = me.hand.includes(c),
      pool = toUp ? me.up : me.hand;
    let best = null,
      bd = 1e9;
    pool.forEach(o => {
      const el = store.els[o.id];
      if (!el) return;
      const m = /([-\d.]+)px\s+([-\d.]+)px/.exec(el.style.translate);
      if (!m) return;
      const cx = +m[1] + store.cw / 2,
        cy = +m[2] + store.ch / 2,
        dist = Math.hypot(cx - d.x, cy - d.y);
      if (dist < bd) {
        bd = dist;
        best = o;
      }
    });
    if (best && bd < store.cw * .9) {
      const h = toUp ? id : best.id,
        u = toUp ? best.id : id;
      if (Shed.swap(g, 0, h, u)) {
        buzz('play');
        if (store.remote) store.remote.send({ type: 'swap', hand: h, up: u });
      }
      Shed.sortHand(g.rules, me.hand);
      checkpointDaily(g);
      store.ui.swapSel = null;
    }
    render();
    return;
  }
  if (Shed.canAct(g, 0) && d.y < L.meTableCy - store.ch * .6) {
    if (!humanLegal(c)) {
      if (Shed.zone(g,me) === 'up' && me.up.includes(c) && g.pile.length && !g.openingRank && !g.pending && !Shed.canAnyPlay(g,0))
        return humanPlay(store.ui.sel.includes(id) ? store.ui.sel.slice() : [id]);
      shake(id);
      SFX.bad();
      render();
      return;
    }
    const ids = store.ui.sel.includes(id) ? store.ui.sel.slice() : [id];
    store.ui.sel = [];
    render();
    humanPlay(ids);
    return;
  }
  render();
}

export function initInput() {
window.addEventListener('pointermove', e => {
  if (!store.ui.pd) return;
  if (!store.ui.drag) {
    if (Math.hypot(e.clientX - store.ui.pd.sx, e.clientY - store.ui.pd.sy) < 10) return;
    store.ui.drag = {
      id: store.ui.pd.id,
      active: true,
      x: 0,
      y: 0
    };
  }
  const p = tableXY(e);
  store.ui.drag.x = p.x;
  store.ui.drag.y = p.y;
  render();
});
window.addEventListener('pointerup', e => endDrag(e, false));
window.addEventListener('pointercancel', e => endDrag(e, true));
// with a group lifted, Play is "just one" (the card you tapped) and Play all is the whole group
$('#bPlay').onclick = () => humanPlay(null, 'button');
$('#bAll').onclick = () => humanPlay();
// the pot outline takes a tap too, for when the pile is empty
$('#ring').onclick = () => {
  if (store.ui.sel.length) humanPlay();
};
$('#bPick').onclick = () => {
  if (store.ui.busy || store.game.pending) return;
  const g = store.game, me = g.players[0];
  if (Shed.zone(g,me) === 'up' && me.up.length > 1)
    return hint('Tap the face-up card to take with the pile');
  store.ui.busy = true;
  if (store.remote && store.game.follow && store.game.follow.pi!==0)
    return store.remote.contest({type:'pickup'},()=>Shed.pickUp(store.game,0));
  const r = Shed.pickUp(store.game, 0);
  if (r.ok && store.remote) store.remote.send({ type: 'pickup' });
  afterAction(r);
};
// face-down follow-up: stop trying and end the go
$('#bDone').onclick = () => {
  const g = store.game;
  if (store.ui.busy || !g || !g.follow || g.follow.pi !== 0) return;
  if (store.remote) return store.remote.done();
  store.ui.busy = true;
  afterAction(Shed.followDone(g, 0));
};
$('#bReady').onclick = () => {
  if (store.tour) { store.tour.lock = false; return; }
  const g = store.game;
  if (g.phase !== 'swap' || store.ui.busy) return;
  hideTableRules();
  store.ui.busy = true;
  store.ui.swapSel = null;
  if (store.remote) return store.remote.ready();
  setMsg('Face-up cards locked');
  store.ui.locked = true;
  render();
  lockStamp();
  later(() => {
    // CPUs rearrange in front of you
    g.players.forEach((p, i) => {
      if (!p.human) Shed.cpuSwap(g, i);
    });
    render();
    later(() => {
      store.ui.locked = false;
      Shed.startPlay(g);
      checkpointDaily(g);
      countRules();
      setMsg(who(g.turn) + (g.turn === 0 ? ' go' : ' goes') + ' first (lowest card)');
      render();
      later(advance, 900);
    }, 900);
  }, 700);
};
$('#bSkip').onclick = () => {
  const g = store.game;
  if (g.phase !== 'play' || !g.players[0].out) return;
  store.gen++;
  store.ui.busy = true;
  let guard = 0;
  while (g.phase === 'play' && guard++ < 4000) {
    const r = Shed.cpuTurn(g, g.turn);
    if (!r.ok) break;
  }
  store.ui.hold = null;
  store.ui.reveal = null;
  render();
  later(advance, 100);
};

// waiting on the CPUs? a tap anywhere on the table hurries the next one along
$('#table').addEventListener('pointerdown', () => {
  const g = store.game;
  if (g && g.phase === 'play' && store.ui.busy && !store.remote && !store.tour) hurry();
});
// ---------- profiles, records, achievements ----------
}


store.tapHook = humanTap;
export { humanPlay, humanTap, onDown, shake };
