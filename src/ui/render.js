import { skipCue } from './skip-cue.mjs';
import { swapHint } from './solo67.mjs';
import { moveCard, pickupOrder } from './card-motion.js';
import Shed from '../engine.js';
import { $, table } from './dom.js';
import { ordinal, spd, store } from './state.js';
import { allCards, findCard } from './cards.js';
import { beatCheck } from './beat.js';
import { syncMirror } from './access.js';
import { dailyBar } from './dailyshow.js';
import { watchTable } from './last-card.js';

// ---------- layout ----------
function computeLayout(model = store, replay = false) {
  const g = model.game,
    W = replay ? 390 : table.clientWidth,
    H = replay ? 800 : table.clientHeight - (parseFloat(getComputedStyle(table).paddingBottom) || 0),
    pos = {};
  const me = g.players[0],
    cpus = g.players.slice(1),
    m = cpus.length;
  // 4 or 5 at the table: opponents sit round it like a card room (two across the top, one each side),
  // small and readable, while the space goes to the player's own cards
  const wide = m >= 3, nTop = m === 3 ? 1 : 2, hsT = .32, scT = .42;
  // a short table (the sideways one on a phone) can't fit a 38pt card and its hand: let the cards shrink (Matt, 13 Dec)
  const maxCard = W >= 600 ? 148 : 92;
  const floorCw = H < 420 ? 24 : 38;
  model.cw = wide ? Math.max(floorCw, Math.min(W / 5.1, (H - 152) / (hsT + 1.22 * scT + 3.92) / 1.4, maxCard)) : Math.max(floorCw, Math.min(W / 5.1, m > 1 ? (H - 130) / 5.9 / 1.4 : (H - 140) / 5.15 / 1.4, maxCard));
  // Keep the player's cards at full size by compacting the opponent first.
  const lesson = !!model.tour;
  const tallFan = me.hand.length > 1 && (W - 14 - model.cw * .86) / (me.hand.length - 1) < 38;
  const compactDuel = m === 1 && H >= 460 && (H < 680 || tallFan);
  if (compactDuel) model.cw = Math.min(W / 5, (H - 141) / 4.32 / 1.4, maxCard);
  const notch = lesson ? parseFloat(getComputedStyle(table).paddingTop) || 0 : 0;
  const narration = lesson ? (W <= 365 ? 128 : 120) : 0;
  if (lesson) model.cw = Math.max(32, Math.min(W / 4.85, (H - notch - 102 - narration) / 4.32 / 1.4, maxCard));
  // Leave enough vertical room for three rows, including a raised selection.
  if (tallFan)
    model.cw = Math.min(model.cw, Math.max(floorCw, (H - 255) / 5.8));
  model.ch = model.cw * 1.4;
  if (!replay) table.style.setProperty('--cw', model.cw + 'px');
  const L = {
    W,
    H
  };
  const panelW = wide ? W / nTop : W / m,
    sc = lesson || compactDuel ? .5 : m === 1 ? .8 : wide ? Math.min(scT, (panelW - 16) / (model.cw * 3.16)) : Math.min(.56, (panelW - 16) / (model.cw * 3.16)),
    hs = lesson || compactDuel ? .29 : m === 1 ? .52 : wide ? sc * hsT / scT : sc * .75,
    t0 = notch + (m === 1 ? 6 : 24);
  L.inset = notch;
  L.panels = cpus.map((p, k) => W * (k + .5) / m);
  L.m = m;
  L.gap = wide ? .98 : 1.35;
  L.drawS = wide ? .8 : 1;
  L.cpuHandCy = t0 + model.ch * hs * .5;
  const cpuTop = t0 + model.ch * hs + 8;
  L.cpuTableCy = cpuTop + model.ch * sc * .5;
  const cpuBot = cpuTop + model.ch * sc * 1.22;
  L.statusY = cpuBot + 4;
  if (lesson) $('#cap').style.setProperty('--voice-y', (cpuBot + 6) + 'px');
  const cTop = cpuBot + (lesson ? narration : 53);
  L.centerCy = cTop + model.ch * .5;
  L.btnY = cTop + model.ch + 8;
  const meTop = L.btnY + 44;
  L.meTableCy = meTop + model.ch * .5;
  const meBot = meTop + model.ch * 1.22;
  L.meHandCy = meBot + 10 + model.ch * .5 + model.ch * .2;
  const spare = Math.max(0, H - (L.meHandCy + model.ch * .5 + 12));
  L.centerCy += spare * .2;
  L.btnY += spare * .2;
  L.meTableCy += spare * .45;
  L.meHandCy += spare * .75;
  const drawX = W / 2 - model.cw * L.gap,
    pileX = W / 2,
    burnX = W / 2 + model.cw * L.gap;
  // one entry per opponent: where its hand, its table cards and its name go
  L.seats = cpus.map((p, k) => ({ cx: L.panels[k], handCy: L.cpuHandCy, tableCy: L.cpuTableCy, sc, hs, w: panelW, kf: m === 1 ? 1.2 : 1.08, labelTop: 4 }));
  if (wide) {
    const half = model.cw * 1.38 + 4,
      sideW = Math.max(60, W / 2 - half - 2),
      scS = Math.min(.4, (sideW - 6) / (model.cw * 2.64)),
      hsS = scS * .75,
      sideH = 16 + model.ch * hsS + 4 + model.ch * scS * 1.22,
      top = Math.max(L.statusY + 40, L.centerCy + 6 - sideH / 2),
      side = { handCy: top + 16 + model.ch * hsS * .5, tableCy: top + 16 + model.ch * hsS + 4 + model.ch * scS * .5, sc: scS, hs: hsS, w: sideW, kf: .82, labelTop: top, side: true };
    const tops = Array.from({ length: nTop }, (_, j) => ({ cx: W * (j + .5) / nTop, handCy: L.cpuHandCy, tableCy: L.cpuTableCy, sc, hs, w: panelW, kf: 1.08, labelTop: 4 }));
    const left = Object.assign({ cx: sideW / 2 + 2 }, side), right = Object.assign({ cx: W - sideW / 2 - 2 }, side);
    L.seats = (m === 3 ? [left, tops[0], right] : [left, tops[0], tops[1], right]);
    L.panels = L.seats.map(x => x.cx);
  }
  L.drawX = drawX;
  L.burnX = burnX;
  L.pileX = pileX;
  // intro: everything stacked on the draw spot
  if (model.ui.intro) {
    const all = allCards(g),
      blank = model.ui.intro === 'blank';
    all.forEach((c, i) => {
      pos[c.id] = {
        zone: 'deck',
        cx: drawX - i / all.length * 3,
        cy: L.centerCy - i / all.length * 3 - (blank ? 70 : 0),
        rot: 0,
        s: 1,
        z: i,
        down: true,
        op: blank ? 0 : 1,
        nosh: i < all.length - 3
      };
    });
    return {
      pos,
      L
    };
  }
  // Deal the back immediately. Only the server can reveal its rank.
  const stock = g.draw;
  stock.forEach((c, i) => {
    const f = i / Math.max(1, stock.length);
    pos[c.id] = {
      zone: 'stock',
      cx: drawX - f * 3,
      cy: L.centerCy - f * 3,
      rot: 0,
      s: L.drawS,
      z: i,
      down: true,
      nosh: i < g.draw.length - 3
    };
  });
  const holdSet = new Set((model.ui.hold || []).map(c => c.id));
  // Keep the departing pile visible until its release animation starts.
  const rawPile = model.ui.hold ? model.ui.hold.concat(g.pile.filter(c => !holdSet.has(c.id))) : g.pile;
  const pileList = visiblePile(g.rules, rawPile);
  let ghostFrom = pileList.length;
  if (!model.ui.hold) while (ghostFrom > 0 && Shed.effect(g.rules, pileList[ghostFrom - 1]) === 'transparent') ghostFrom--;
  // a live stinger smoulders round its edge until it's picked up or covered by another stinger
  // Every stinger and invisible card stacked on a live stinger catches fire too, and they all burn until someone is stung.
  const fire = new Set();
  if (!model.ui.hold) {
    let k = pileList.length, low = -1;
    while (k > 0 && ['stinger', 'transparent'].includes(Shed.effect(g.rules, pileList[k - 1]))) {
      k--;
      if (Shed.effect(g.rules, pileList[k]) === 'stinger') low = k;
    }
    if (low >= 0) for (let i = low; i < pileList.length; i++) fire.add(pileList[i].id);
  }
  // Show all four rank corners during the existing burn hold, without adding a wait.
  const four = model.ui.hold && g.lastEvent?.burned && pileList.length >= 4 &&
    pileList.slice(-4).every(card => card.rank === pileList[pileList.length - 1].rank);
  // Fan just this move, excluding any eights from the previous turn.
  const skipCount = !g.online && !g.meta?.online && g.players.length >= 3 &&
    g.lastEvent?.skippedAll?.length > 1 && !model.ui.hold ?
    Math.min(4,g.lastEvent.count || g.lastEvent.cards?.length || 1) : 1;
  pileList.forEach((c, i) => {
    const spread = four && i >= pileList.length - 4;
    const fanned = skipCount > 1 && i >= pileList.length - skipCount;
    const slot = i - pileList.length + (fanned ? (skipCount+1)/2 : 2.5);
    pos[c.id] = {
      zone: 'pile', quad: spread,
      cx: fanned ? pileX + slot * model.cw * .32 : spread ? pileX + slot * model.cw * .48 : pileX + (c.id * 53 % 9 - 4) * 1.6,
      cy: spread || fanned ? L.centerCy : L.centerCy + (c.id * 29 % 9 - 4) * 1.6,
      rot: spread || fanned ? slot * 3 : (c.id * 37 % 13 - 6) * 1.6,
      s: spread ? .91 : 1,
      z: 100 + i,
      down: false,
      nosh: i < pileList.length - 4,
      ghost: i >= ghostFrom,
      liveFace: i === pileList.length - 1,
      below: i >= ghostFrom && ghostFrom ? pileList[ghostFrom - 1].rank : null,
      sting: fire.has(c.id)
    };
  });
  g.burned.forEach((c, i) => {
    if (pos[c.id]) return;
    pos[c.id] = {
      cx: burnX + (c.id * 7 % 5 - 2),
      cy: L.centerCy + (c.id * 11 % 5 - 2),
      rot: c.id * 31 % 13 - 6,
      s: .62,
      z: i,
      down: true,
      nosh: true
    };
  });
  const placeTable = (p, cx, cy, sz, kf) => {
    const sx = i => cx + (i - 1) * model.cw * kf * sz;
    p.down.forEach((c, i) => {
      if (c._slot == null) c._slot = i;
      const rv = model.ui.reveal === c.id;
      // face-down follow-up: a face-down card of mine I have already turned over shows its face, to me only
      const pk = p === me && !rv && !c.hidden && (p.known || []).includes(c.id);
      pos[c.id] = {
        zone: 'down',
        cx: sx(c._slot),
        cy: rv ? cy + model.ch * .1 * sz : cy,
        rot: 0,
        s: rv ? Math.min(1, sz * 1.25) : sz,
        z: rv ? 300 : 20,
        down: !rv && !pk,
        mine: p === me,
        peek: pk
      };
    });
    p.up.forEach((c, i) => {
      if (g.phase === 'swap' || c._uslot == null) c._uslot = i;
      pos[c.id] = {
        zone: 'up',
        cx: sx(c._uslot),
        cy: cy + model.ch * .22 * sz,
        rot: 0,
        s: sz,
        z: 30,
        down: false
      };
    });
  };
  cpus.forEach((p, k) => { const S = L.seats[k]; placeTable(p, S.cx, S.tableCy, S.sc, S.kf); });
  placeTable(me, W / 2, L.meTableCy, 1, 1.2);
  model.ui.handRaise = 0;
  const fan = (cards, cx, cy, scale, down, isMe, maxW, zBase = 200, split = true) => {
    cards = cards.filter(c => !holdSet.has(c.id));
    const n = cards.length;
    if (!n) return;
    const maxSpread = maxW - model.cw * scale - 8;
    // a big hand on a small phone: when each card would show less than a thumb's width (about 44pt), lay it out in two
    // rows, the back row raised so its corners stay visible and tappable (launch review, 6 Dec: a 16-card hand at 375 wide
    // showed 33pt per card and taps landed on the neighbour)
    // A very big hand (a 24-card pick-up) takes a third row, so every card keeps its thumb-sized strip (8 Dec).
    // Before splitting, try one row with the cards a little smaller (Matt, 9 Dec: 8 cards in two rows of 4 looked busy).
    // A strip 38pt wide and a whole card tall is still an easy target; below that, rows as before.
    if (isMe && split && n > 1 && maxSpread / (n - 1) < 44) {
      const s1 = scale * .86, sp1 = maxW - model.cw * s1 - 8;
      if (sp1 / (n - 1) >= 38) return fan(cards, cx, cy + model.ch * (scale - s1) * .5, s1, down, isMe, maxW, zBase, false);
    }
    if (isMe && split && n > 1 && maxSpread / (n - 1) < 44) {
      const perRow = Math.max(2, Math.floor(maxSpread / 44) + 1);
      const rows = Math.min(3, Math.ceil(n / perRow)), each = Math.ceil(n / rows), lift = Math.max(model.ch * .46, L.H < 560 ? 44 : 50);
      model.ui.handRaise = lift * (rows - 1); // your name plate and the chat button move up with the back rows
      for (let r = 0; r < rows; r++) fan(cards.slice(r * each, (r + 1) * each), cx, cy - lift * (rows - 1 - r), scale, down, isMe, maxW, zBase + r * 100, false);
      return;
    }
    const step = n > 1 ? Math.min(isMe ? Math.max(44, model.cw * (n <= 3 ? 1.12 : .82)) : model.cw * .3 * scale, maxSpread / (n - 1)) : 0;
    // a card picked with matching cards still in hand: the matching ones rise with it and the fan opens round them,
    // so in a big hand you can see and tap every card of that rank
    const selRank = isMe && model.ui.sel.length ? (findCard(model.ui.sel[0]) || {}).rank : null;
    const inGroup = c => !!selRank && c.rank === selRank;
    const gaps = [];
    for (let i = 0; i < n - 1; i++) gaps.push(step);
    const wide = model.cw * .5;
    if (selRank && step < wide) {
      const g = [];
      for (let i = 0; i < n - 1; i++) if (inGroup(cards[i])) g.push(i);
      if (g.length) {
        const rest = n - 1 - g.length,
          room = maxSpread - g.length * wide,
          other = rest ? Math.max(model.cw * .12, Math.min(step, room / rest)) : 0;
        for (let i = 0; i < n - 1; i++) gaps[i] = g.includes(i) ? wide : other;
      }
    }
    const span = gaps.reduce((a, b) => a + b, 0);
    let x = cx - span / 2;
    cards.forEach((c, i) => {
      const mm = i - (n - 1) / 2;
      const sel = isMe && (model.ui.sel.includes(c.id) || model.ui.swapSel === c.id);
      const twin = !sel && inGroup(c);
      pos[c.id] = {
        zone: 'hand',
        cx: x,
        cy: cy + (isMe && model.ui.handRaise ? 0 : Math.min(mm * mm * .9, 16)) * (isMe ? 1 : -.3) * (isMe ? 1 : scale) - (sel ? model.ch * .3 : twin ? model.ch * .2 : 0),
        rot: isMe && model.ui.handRaise ? 0 : mm * (n > 6 ? 1.1 : 2.2) * (isMe ? 1 : -1),
        s: scale,
        z: zBase + i + (sel || twin ? 500 : 0),
        down: down || !!c.hidden
      };
      x += gaps[i] || 0;
    });
  };
  cpus.forEach((p, k) => { const S = L.seats[k]; fan(p.hand, S.cx, S.handCy, S.hs, true, false, S.w); });
  fan(me.hand, W / 2, L.meHandCy, 1, false, true, W - 6);
  // the final face-down card, lifted to the middle of the felt for everyone to watch it turn
  if (model.ui.big) pos[model.ui.big.id] = model.ui.big.stage==='land'
    ? {cx:L.pileX,cy:L.centerCy,rot:0,s:1,z:3000,down:false}
    : { cx: W / 2, cy: (L.centerCy + L.meTableCy) / 2, rot: 0, s: 1.9, z: 3000, down: !model.ui.big.face };
  if (model.ui.drag && model.ui.drag.active && pos[model.ui.drag.id]) pos[model.ui.drag.id] = {
    cx: model.ui.drag.x,
    cy: model.ui.drag.y - model.ch * .2,
    rot: 0,
    s: 1.1,
    z: 2000,
    down: false
  };
  return {
    pos,
    L
  };
}

function humanLegal(c) {
  const g = store.game;
  if (Shed.canAdd(g, 0, c)) return true;
  if (!Shed.canAct(g, 0) || store.ui.busy || g.pending) return false;
  if (Shed.zone(g, g.players[0]) === 'down') return g.players[0].down.includes(c);
  return Shed.legalGroups(g,0).some(group=>group.includes(c));
}

function render() {
  if (!store.game) return;
  watchTable(store.game, computeLayout, statusText);
  const {
    pos,
    L
  } = computeLayout();
  store.lastL = L;
  const g = store.game,
    me = g.players[0],
    z = Shed.zone(g, me);
  const fromUp = me.up.some(c => c.id === store.ui.swapSel);
  const canTapSwap = g.phase === 'swap' && !me.ready && !store.ui.locked && !store.ui.busy && !store.ui.intro;
  const myTurn = Shed.canAct(g, 0) && !g.pending && !store.ui.busy && !store.ui.intro;
  if (g.phase !== 'play' || store.tour || store.settings.oneTap || skipCue(g)) store.ui.playTip = false;
  $('#playTip').classList.toggle('hidden', !store.ui.playTip);
  table.classList.toggle('blank', store.ui.intro === 'blank');
  dailyBar(g);
  table.classList.toggle('hideui', !!store.ui.hideui);
  table.classList.toggle('wide', L.m >= 3);
  table.classList.toggle('flipping', !!store.ui.big);
  if (store.ui.big && !$('#dim')) $('#cards').insertAdjacentHTML('afterbegin', '<div id="dim"></div>');
  const miss = store.ui.big?.noMatch && store.ui.big.stage === 'verdict';
  if (miss && !$('#noMatch')) {
    $('#cards').insertAdjacentHTML('beforeend', '<div id="noMatch" role="status"><span class="stung">NO MATCH</span> 😂</div>');
  } else if (!miss) $('#noMatch')?.remove();
  const exchange = store.tour && store.tour.exchange;
  const cue = $('#swapCue');
  cue.hidden = !exchange;
  if (exchange) {
    const a = pos[exchange.id], b = pos[exchange.dest];
    cue.style.left = (a.cx + b.cx) / 2 + 'px';
    cue.style.top = (a.cy + b.cy) / 2 + 'px';
    cue.style.setProperty('--angle', Math.atan2(b.cx - a.cx, a.cy - b.cy) + 'rad');
  }
  // Reserve one thumb row across the width. A tall fan needs its controls
  // underneath it, never above three rows next to the pile. Use destination
  // coordinates so selection and animations cannot move the row mid-tap.
  const group = myTurn ? store.ui.sel.map(id => pos[id]).filter(Boolean) : [];
  const hand = me.hand.map(c => pos[c.id]).filter(p => p?.zone === 'hand');
  const dock = !!store.ui.handRaise || !hand.length;
  let actionY = L.H - 54;
  if (hand.length && !store.ui.drag?.active) {
    if (dock) {
      const lift = L.meHandCy + store.ch / 2 - actionY + 8;
      for (const p of hand) p.cy -= lift;
      L.meHandCy -= lift;
    } else {
      actionY = L.meHandCy - store.ch * .8 - 54;
    }
    // Preserve a gap between the face-up row and the nearest selected card.
    const bottom = dock ? L.meHandCy - store.ui.handRaise - store.ch * .8 : actionY;
    const top = L.btnY + 19;
    const scale = Math.min(1, Math.max(.32, (bottom - top - 5) / (store.ch * 1.22)));
    for (const c of me.up.concat(me.down)) {
      const p = pos[c.id];
      if (!p || (p.zone !== 'up' && p.zone !== 'down')) continue;
      p.cy = top + (p.cy - L.meTableCy + store.ch / 2) * scale;
      p.s *= scale;
    }
  }
  const cascade = pickupOrder(pos);
  const tapIds = new Set(), dimIds = new Set();
  Object.keys(store.els).forEach(id => {
    const el = store.els[id],
      p = pos[id];
    if (!p) return;
    moveCard(el, +id, p, cascade?.get(el));
    const liveTop = p.zone === 'pile' && !store.ui.hold && p.liveFace;
    el.classList.toggle('table-back', p.zone === 'down' && p.down);
    el.classList.toggle('on-pile', liveTop);
    el.classList.toggle('at-rest', !p.down && (p.zone === 'up' || p.zone === 'hand' || p.peek));
    el.classList.toggle('quad-burn', !!p.quad);
    el.style.translate = p.cx - store.cw / 2 + 'px ' + (p.cy - store.ch / 2) + 'px';
    el.style.rotate = p.rot + 'deg';
    el.style.scale = p.s;
    el.style.zIndex = p.z;
    el.style.opacity = p.op != null ? p.op : 1;
    el.classList.toggle('down', !!p.down);
    el.classList.toggle('mydown', !!(p.down && p.mine));
    el.classList.toggle('nosh', !!p.nosh);
    el.classList.toggle('ghosting', !!p.ghost);

    el.classList.toggle('stinging', !!p.sting);
    el.classList.toggle('peek', !!p.peek);
    const bg = store.ui.big && store.ui.big.id === +id ? store.ui.big : null;
    if (bg) el.style.setProperty('--flip-time', spd(bg.turnMs) + 'ms');
    el.classList.toggle('big', !!bg);
    el.classList.toggle('tease', !!bg && bg.stage === 'tease');
    el.classList.toggle('ok', !!bg && (bg.stage === 'verdict' || bg.stage === 'land') && bg.ok);
    el.classList.toggle('no', !!bg && (bg.stage === 'verdict' || bg.stage === 'land') && !bg.ok);
    const c = findCard(+id);
    let tap = false,
      dim = false;
    if (canTapSwap && c && (me.hand.includes(c) || me.up.includes(c))) tap = !store.tour || exchange?.id === +id || exchange?.dest === +id;
    if (myTurn && c) {
      if (z === 'down' && me.down.includes(c)) tap = true;else if (Shed.playPool(g, me).includes(c)) {
        tap = true;
        dim = !humanLegal(c) && !(z === 'up' && !Shed.canAnyPlay(g,0));
        if (dim && z === 'up') tap = false;
      }
    }
    if (c && !store.ui.big && !store.tour && !store.ui.intro && Shed.canAdd(g, 0, c)) tap = true;
    if (g.pending && store.remote?.turning?.game === g && !store.ui.big && c &&
        g.rules.blindFollow && me.down.includes(c) && c.id !== store.remote.turning.id) tap = true;
    const intent = store.remote?.intent;
    if (intent) tap = intent.extra == null && intent.allowed.has(+id);
    el.classList.toggle('sendingCard', !!intent && (intent.ids.includes(+id) || intent.extra === +id));
    if (c?.hidden && me.hand.includes(c)) tap = dim = false;
    if (tap) tapIds.add(+id);
    if (myTurn && c && me.up.includes(c) && !tap) dim = true;
    if (dim) dimIds.add(+id);
    el.classList.toggle('tap', tap);
    el.classList.toggle('dim', dim);
    el.classList.toggle('dragging', !!(store.ui.drag && store.ui.drag.active && store.ui.drag.id === +id));
    el.classList.toggle('sel', store.ui.sel.includes(+id) || store.ui.swapSel === +id);
    el.classList.toggle('twin', !!(c && myTurn && tap && store.ui.sel.length && !store.ui.sel.includes(+id) && c.rank === (findCard(store.ui.sel[0]) || {}).rank));
    el.classList.toggle('pulse', canTapSwap && store.ui.swapSel != null && c && (fromUp ? me.hand : me.up).includes(c));
    const swaps = me.up.includes(c) && (store.tour ? store.tour.swaps :
      g.phase === 'swap' && (store.ui.locked ? 'locked' : canTapSwap && store.ui.swapSel != null && 'open'));
    el.classList.toggle('swap-target', !!exchange && exchange.dest === +id);
    el.classList.toggle('swap-open', swaps === 'open');
    el.classList.toggle('swap-locked', swaps === 'locked');
    if (swaps === 'locked') el.style.setProperty('--seal-delay', me.up.indexOf(c) * 110 + 'ms');
    el.classList.toggle('lesson-focus', !!store.tour?.focus?.includes(+id));
    el.classList.toggle('first-play', !!(store.tour && g.openingRank && store.tour.glow === +id && !store.ui.sel.length));
    el.classList.toggle('glow', !!(store.tour && store.tour.glow === +id));
  });
  // labels
  const lm = $('#lblMe');
  lm.style.left = '12px';
  // a wide hand can run under the name plate (7 cards at 390pt): when the leftmost card reaches the plate, the plate
  // lifts above the row so no card hides it (Matt, 9 Dec)
  const mineP = me.hand.concat(me.up).map(c => pos[c.id]).filter(Boolean);
  const plateRight = 12 + (lm.offsetWidth || 96) + 40; // 40px clearance so a card never sits against the name plate
  const leftEdge = mineP.length ? Math.min(...mineP.map(q => q.cx - store.cw * q.s / 2)) : Infinity;
  const plateLift = leftEdge < plateRight ? store.ch * .5 + 6 : 0;
  lm.style.top = L.meHandCy - store.ch * .5 - 18 - (store.ui.handRaise || 0) - plateLift + 'px';
  // the chat / react button sits level with your name plate, on the right, clear of your hand
  const cb = $('#chatBtn');
  if (cb) {
    cb.style.top = L.meHandCy - store.ch * .5 - 30 - (store.ui.handRaise || 0) + 'px';
    cb.style.bottom = 'auto';
  }
  const skipInfo = skipCue(g);
  const activeSeat = skipInfo?.turn ?? g.turn;
  lm.classList.toggle('active', g.phase === 'play' && activeSeat === 0);
  lm.classList.toggle('skippedSeat', !!skipInfo?.skipped.includes(0));
  lm.classList.toggle('out', me.out);
  g.players.slice(1).forEach((p, k) => {
    const l = $('#lblP' + p.id);
    if (!l) return;
    if (L.m === 1) {
      l.style.left = '12px';
      l.style.top = (L.inset + 12) + 'px';
    } else {
      l.style.left = L.seats[k].cx + 'px';
      l.style.top = L.seats[k].labelTop + 'px';
      l.style.maxWidth = L.seats[k].side ? L.seats[k].w + 'px' : '';
      l.classList.toggle('sd', !!L.seats[k].side);
    }
    l.querySelector('.nm').textContent = p.name;
    const av = l.querySelector('.av');
    const computer = !g.online || g.bots?.includes(p.id);
    av.textContent = computer ? 'CPU' : (p.name || '?').trim().charAt(0).toUpperCase();
    av.style.fontSize = computer ? '8px' : '';
    av.style.width = computer ? '24px' : '';
    av.style.setProperty('--h', (p.id * 67 + 20) % 360);
    const ct = l.querySelector('.ct');
    // "3 cards", not a bare 3 next to the name, which read as "CPU 3" (Matt, 9 Dec)
    ct.textContent = p.out ? 'out' : p.hand.length ? p.hand.length + (p.hand.length === 1 ? ' card' : ' cards') : '';
    ct.style.display = ct.textContent === '' ? 'none' : '';
    l.classList.toggle('active', g.phase === 'play' && activeSeat === p.id);
    l.classList.toggle('skippedSeat', !!skipInfo?.skipped.includes(p.id));
    l.classList.toggle('out', p.out);
  });
  const dc = $('#drawCount');
  dc.style.left = L.drawX + 'px';
  dc.style.top = L.centerCy + store.ch * .5 + 4 + 'px';
  dc.textContent = g.draw.length ? 'Draw: ' + g.draw.length + ' left' : 'Draw empty';
  const bc = $('#burnCount');
  bc.style.left = L.burnX + 'px';
  bc.style.top = L.centerCy + store.ch * .34 + 4 + 'px';
  bc.textContent = g.burned.length && !store.ui.intro ? 'Burned ' + g.burned.length : '';
  const dr = $('#dir');
  dr.style.left = L.pileX + store.cw * L.gap + 'px';
  dr.style.top = L.centerCy - store.ch * .34 - 24 + 'px';
  dr.textContent = g.dir === 1 ? '↻' : '↺';
  // which way play goes only matters when a card can reverse it and three or more are still in
  const canReverse = Shed.RANK_LIST.some(r => Shed.effect(g.rules, { rank: r }) === 'reverse');
  dr.style.display = canReverse && g.players.filter(q => !q.out).length > 2 ? '' : 'none';
  dr.title = g.dir === 1 ? 'Clockwise' : 'Counter-clockwise';
  const ring = $('#ring');
  ring.style.left = L.pileX - store.cw * .62 + 'px';
  ring.style.top = L.centerCy - store.ch * .62 + 'px';
  ring.style.width = store.cw * 1.24 + 'px';
  ring.style.height = store.ch * 1.24 + 'px';
  const dragging = store.ui.drag && store.ui.drag.active;
  if (g.pile.length) delete ring.dataset.empty; else ring.dataset.empty = '1';
  ring.classList.toggle('live', !!dragging && g.phase === 'play');
  ring.classList.toggle('hot', !!dragging && g.phase === 'play' && store.ui.drag.y < L.meTableCy - store.ch * .6);
  const wm = $('#wm');
  wm.style.visibility = store.ui.handRaise ? 'hidden' : '';
  wm.style.top = L.centerCy - 30 + 'px';
  const st = $('#status'),
    ms = $('#msg');
  st.style.top = L.statusY + 'px';
  ms.style.top = L.statusY + 20 + 'px';
  table.style.setProperty('--rules-room', Math.max(90, L.btnY - 16) + 'px');
  $('#actions').style.top = L.btnY + 'px';
  $('#flash').style.top = L.centerCy - 30 + 'px';
  const lk = $('#lock'),
    topc = Shed.effectiveTop(g.rules, g.pile),
    isSt = !!topc && Shed.effect(g.rules, topc) === 'stinger' && g.phase === 'play' && !store.ui.intro;
  lk.style.left = L.pileX + 'px';
  lk.style.top = L.centerCy - store.ch * .5 - 10 + 'px';
  lk.classList.toggle('on', isSt && !store.ui.hold);
  if (isSt) {
    $('#lockT').textContent = lockText(g, topc);
  }
  if (g.turn !== store.ui.turnOf || g.phase !== 'play') { store.ui.turnOf = g.phase === 'play' ? g.turn : null; store.ui.turnSince = Date.now(); }
  st.classList.toggle('skipTurn', !!skipInfo);
  const stT = statusText();
  if (st.textContent !== stT) st.textContent = stT;
  $('#bReady').classList.toggle('hidden', !(g.phase === 'swap' && !store.ui.busy && !store.ui.intro && (!store.tour || store.tour.lock)));
  $('#bPlay').classList.toggle('hidden', !(myTurn && store.ui.sel.length));
  $('#ring').classList.toggle('target', !!(myTurn && store.ui.sel.length));
  // a lifted group: Play sends exactly the lifted cards (keep any back by tapping them)
  if (store.ui.sel.length) {
    const c = findCard(store.ui.sel[0]), n = store.ui.sel.length;
    // how many of this rank stay in hand, so the button says what happens to them (Matt, 11 Dec)
    const g0 = store.game, all = Shed.playPool(g0, g0.players[0]);
    const held = all.filter(o => o.rank === c.rank && !store.ui.sel.includes(o.id)).length;
    $('#bPlay').textContent = (n > 1 ? 'Play ' + n + ' ' + c.rank + 's' : 'Play ' + c.rank) + (n > 1 && held ? ', keep ' + held : '') // 14 Dec: 'keep' only when a group is played and some stay back;
    if (z === 'up' && !humanLegal(c)) $('#bPlay').textContent = 'Take ' + n + ' + pile';
    $('#bPlay').classList.toggle('primary', true);
  }
  $('#bAll').classList.add('hidden');
  const mustPick = myTurn && z !== 'down' && !Shed.canAnyPlay(g, 0);
  $('#bPick').classList.toggle('hidden', !mustPick || z === 'up' && me.up.length > 1);
  $('#bPick').textContent = z === 'up' ? 'Take card + pile' : 'Pick up pile';
  // Only offer Done if a skip or forced effect prevents another seat taking the turn.
  $('#bDone').classList.toggle('hidden', !(g.follow?.pi===0 && !g.players.some((_,i)=>i && Shed.canAct(g,i))));
  // the race is open (Matt, 12 Dec): my face-down cards get a quiet outline while another player's try is running
  $('#table').classList.toggle('race-open', !!(myTurn && g.follow && g.follow.pi !== 0 && z === 'down'));
  $('#bSkip').classList.toggle('hidden', !(g.phase === 'play' && me.out) || !!g.online);
  const row = $('#actions');
  const buttons = row.querySelectorAll('button:not(.hidden)');
  table.classList.toggle('actionReady', buttons.length > 0 || !!store.remote?.intent || !!store.ui.sel.length);
  const quick = $('#table > #chips');
  if (quick && cb && !buttons.length) quick.style.top = parseFloat(cb.style.top) + 4 + 'px';
  row.style.pointerEvents = 'none';
  for (const button of buttons) button.style.pointerEvents = 'auto';
  lm.style.visibility = '';
  if (buttons.length) {
    row.style.top = actionY + 'px';
    if (cb) cb.style.top = actionY - 1 + 'px';
    const right = cb?.offsetWidth ? cb.offsetLeft - 6 : L.W - 10;
    row.style.width = 'max-content';
    const width = row.offsetWidth;
    const xs = group.map(p => p.cx);
    const center = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : L.W / 2;
    const x = Math.max(10, Math.min(center - width / 2, right - width));
    row.style.left = x + 'px';
    row.style.right = 'auto';

    lm.style.top = actionY + 6 + 'px';
    if (x < lm.offsetWidth + 18) lm.style.visibility = 'hidden';
  } else {
    row.style.left = row.style.right = row.style.width = '';
  }
  // A reminder only owns the empty action row. Retire it for good when a
  // button appears so deselecting a card cannot replay an old reminder.
  const reminder = $('#rhint');
  if (reminder && $('#actions button:not(.hidden)')) reminder.remove();
  syncMirror(g, { tap: tapIds, dim: dimIds, picking: myTurn && z === 'down',
    taking: mustPick && z === 'up' && !!g.pile.length && !g.openingRank ?
      new Set(me.up.filter(c => !humanLegal(c)).map(c => c.id)) : null });
  beatCheck();
}

function lockText(g, top) {
  const others = Shed.RANK_LIST.filter(rank => rank !== top.rank && Shed.canPlayCard(g.rules, {rank}, g.pile));
  return others.length > 2 ? top.rank + ' or invisible' : [top.rank, ...others].join(' or ') + ' only';
}

function statusText() {
  if (store.remote?.intent) return store.remote.intent.extra != null ? 'Matching card selected…' : 'Confirming move…';
  const g = store.game;
  if (store.tour && store.tour.ending) return '';
  if (store.tour && g.phase === 'swap') {
    if (store.tour.swaps === 'locked') return 'Face-up cards locked';
    const pair = store.tour.exchange;
    if (pair) return 'Swap ' + findCard(pair.id).rank + ' with ' + findCard(pair.dest).rank;
    return store.tour.lock ? 'Ready to lock in' : 'Setup • Swaps open';
  }
  if (store.ui.intro || store.ui.hideui) return '';
  const skipInfo = skipCue(g);
  if (skipInfo) return skipInfo.text;
  if (!store.settings.tips && g.phase !== 'over' && !(g.phase === 'play' && g.players[0].out)) return g.phase === 'play' ? (g.turn !== 0 ? g.players[g.turn].name + '…' : 'Your turn') : '';
  if (g.phase === 'swap') {
    if (store.ui.busy) return '';
    if (store.ui.swapSel == null && g.rules.ranks.Joker) return 'Extreme \u00b7 Include red or play a Joker';
    if (store.ui.swapSel == null) return (store.settings.ruleHints !== false && swapHint(g)) || 'Tap either row to swap or lock in';
    if (store.settings.ruleHints !== false && swapHint(g)) {
      const picked = g.players[0].hand.find(c => c.id === store.ui.swapSel);
      if (picked?.rank === '10') return 'Tap face-up to save the burn for later';
      if (picked?.rank === '2') return 'Tap face-up to save the reset for later';
    }
    return g.players[0].up.some(c => c.id === store.ui.swapSel) ? 'Choose a hand card to swap' : 'Choose a face-up card to swap';
  }
  if (g.phase === 'over') return '';
  if (g.players[0].out) return 'You finished ' + ordinal(g.finished.indexOf(0) + 1) + '. Watching play';
  if (g.turn !== 0 && Shed.canAct(g, 0)) return 'Your turn. Play now';
  if (g.turn !== 0 && !store.tour) {
    const match = Shed.playPool(g, g.players[0]).find(c => Shed.canAdd(g, 0, c));
    if (match) return 'Tap another ' + match.rank + ' before ' + g.players[g.turn].name + ' plays';
  }
  if (g.turn !== 0) {
    // online, say how long it has been, so a long wait reads as "they've put the phone down", not as a broken game
    const n = g.players[g.turn].name;
    if (g.online && store.ui.turnSince) {
      const s = Math.floor((Date.now() - store.ui.turnSince) / 1000);
      if (s >= 60) return 'Waiting for ' + n + ' · ' + Math.floor(s / 60) + ' min';
      if (s >= 15) return n + ' is thinking… ' + s + ' s';
    }
    return n + ' is thinking…';
  }
  if (store.ui.busy) return '';
  const me = g.players[0],
    z = Shed.zone(g, me);
  if (z === 'up' && g.pile.length && !Shed.canAnyPlay(g,0)) return 'Tap a face-up card to take with the pile';
  if (g.follow && g.follow.pi === 0) return 'Another ' + g.follow.rank + '? Try a face-down card';
  if (Shed.effectiveTop(g.rules,g.pile)?.rank==='Joker' && z !== 'down') return 'Include at least one red card or play a Joker';
  if (g.openingRank) return 'Your turn. Open with ' + g.openingRank;
  if (z === 'down') return 'Pick a hidden card';
  const top = Shed.effectiveTop(g.rules, g.pile);
  if (!g.pile.length && g.repeats >= 3 && Shed.legalGroups(g, 0).length > 1) return 'Same hand again. Try a different lead';
  if (!g.pile.length || !top) return 'Your turn. Play anything';
  const e = Shed.effect(g.rules, top);
  if (e === 'reset') return 'Your turn. Play anything';
  if (e === 'lower') return 'Your turn. Play ' + top.rank + ' or lower';
  if (e === 'stinger') return Shed.canAnyPlay(g, 0) ? 'Play ' + lockText(g, top) : 'Pick up the pile';
  return top.rank === 'A' ? 'Match the Ace or use an action card' : 'Your turn. Play ' + top.rank + ' or higher';
}

function setMsg(t) {
  const m = $('#msg'), v = t || '';
  if (m.textContent !== v) m.textContent = v;
}

function hint(t) {
  if (store.settings.tips) setMsg(t);else setMsg('');
}

// ---------- flow ----------

// Just the status line, for the online wait timer (no card moves).
function refreshStatus() {
  const st = $('#status');
  if (!st || !store.game) return;
  const t = statusText();
  if (st.textContent !== t) st.textContent = t;
}

export { hint, humanLegal, refreshStatus, render, setMsg };

// Only reorder the drawing layer. Card IDs and chronological game history stay intact.
function visiblePile(rules, pile) {
  const last = pile.length - 1;
  if (last < 2 || Shed.RED[pile[last].suit]) return pile;
  let first = last;
  while (first && pile[first - 1].rank === pile[last].rank) first--;
  if (!first || first === last) return pile;
  const prior = Shed.effectiveTop(rules, pile.slice(0, first));
  if (!prior || Shed.effect(rules, prior) !== 'joker') return pile;
  const red = pile.slice(first).find(c => Shed.RED[c.suit]);
  return red ? pile.filter(c => c !== red).concat(red) : pile;
}
