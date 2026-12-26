import { FAST, spd, store } from './state.js';
import { fxOn, pickupTiming } from './fx.js';

// Layout owns the final pose. Only animate the trip between two places on the
// table, leaving drags, selection, hand sorting and the last flip to their owners.
const poses = new WeakMap();
const flights = new WeakMap();
const speed = ms => spd(store.settings.motion === 'fast' ? Math.round(ms * .68) : ms);

export function dealTiming(seats) {
  if (FAST || !fxOn()) return { interval:0, duration:0 };
  return { interval:speed(Math.round(154 / Math.sqrt(seats))), duration:speed(425) };
}

export function stopFlight(el) {
  const active = flights.get(el);
  if (!active) return;
  flights.delete(el);
  active.forEach(a => a.cancel());
  el.classList.remove('in-flight', 'turning');
}

// Rank only cards actually changing zones. Spent stingers go to the burn tray.
export function pickupOrder(pos) {
  const ev = store.game.lastEvent;
  const count = ev?.forced?.count ?? (ev?.type === 'pickup' ? ev.count : ev?.type === 'blind' && !ev.success ? ev.picked : 0);
  if (!(count >= 10) || FAST || !fxOn()) return;
  const cards = [];
  for (const [id, el] of Object.entries(store.els)) {
    const from = poses.get(el);
    if (pos[id]?.zone === 'hand' && from?.zone === 'pile') cards.push({ el, z: from.z });
  }
  if (!cards.length) return;
  const { flight, spread } = pickupTiming(count);
  cards.sort((a,b) => b.z - a.z);
  return new Map(cards.map(({el}, k) => [el, { flight, delay: Math.round(spread * k / Math.max(1, cards.length - 1)) }]));
}

export function moveCard(el, id, to, cascade) {
  const from = poses.get(el);
  poses.set(el, to);
  if (!from || FAST) return;
  if (from === to || (from.zone === to.zone && from.cx === to.cx && from.cy === to.cy &&
      from.s === to.s && from.down === to.down && from.rot === to.rot)) return;
  stopFlight(el);
  if (!from.zone || !to.zone || from.zone === to.zone || !fxOn() || !el.animate) return;

  const deal = store.ui.deal;
  const index = deal?.order.get(id);
  const dealing = index !== undefined && from.zone === 'deck';
  if (!dealing && (from.zone === 'deck' || store.ui.big || store.ui.beat != null ||
      document.body.classList.contains('slowlesson'))) return;
  // Refill just behind the played card. A pickup gathers from the top down.
  const refill = from.zone === 'stock' && to.zone === 'hand';
  const gather = from.zone === 'pile' && to.zone === 'hand';
  const swap = (from.zone === 'hand' && to.zone === 'up') || (from.zone === 'up' && to.zone === 'hand');
  const play = to.zone === 'pile';
  if (!(dealing || refill || gather || swap || play)) return;

  const dx = to.cx - from.cx, dy = to.cy - from.cy;
  const distance = Math.hypot(dx, dy);
  if (distance < 8) return;
  const duration = cascade ? cascade.flight : dealing ? deal.duration : speed(store.tour ? 610 : play ? 260 : refill ? 220 : 360);
  const rankFromTop = Math.max(0, (store.game.lastEvent?.count || 0) - (from.z - 100) - 1);
  const delay = cascade ? cascade.delay : dealing ? index * deal.interval : speed(refill ? 15 : gather ? Math.min(140, rankFromTop*6) : 0);
  const side = swap ? (from.zone === 'hand' ? -1 : 1) : dy < 0 ? 1 : -1;
  const lift = Math.min(store.cw * .48, distance * .15);
  const frames = [];
  // Project a shallow arc on the felt. Scale peaks above the table, then
  // compresses slightly on contact. The paired swap takes opposite lanes.
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, u = Math.min(1, t / .875);
    const travel = 1 - Math.pow(1-u, 1.55);
    const height = 4*u*(1-u);
    const contact = i === 14 ? 1 : i === 15 ? -.22 : 0;
    const x = from.cx + dx*travel + side*lift*height*(cascade ? 1 : swap ? 1 : .58);
    const y = from.cy + dy*travel - lift*height*(swap ? .16 : .56);
    const angle = from.rot + (to.rot-from.rot)*travel + side*height*(cascade ? 13 : dealing ? 9 : 5);
    frames.push({
      translate: (x-store.cw/2)+'px '+(y-store.ch/2)+'px',
      rotate: angle+'deg',
      scale: String(from.s+(to.s-from.s)*travel + height*.085 - contact*to.s*.019)
    });
  }
  el.classList.add('in-flight');
  const options = { duration, delay, fill:'backwards' };
  const path = el.animate(frames, options);
  path.id = dealing ? 'deal' : play ? 'play' : swap ? 'swap' : gather ? 'pickup' : 'refill';
  const active = [path];
  // Waiting cards stay on the pack. Airborne cards clear every resting row.
  const z = 900 + (dealing ? index : to.z);
  active.push(el.animate([{zIndex:z},{zIndex:z}], {duration,delay}));
  if (!!from.down !== !!to.down) {
    el.classList.add('turning');
    const face = value => 'rotateY(' + (value ? 180 : 0) + 'deg)';
    const start = refill ? 0 : .11, end = refill ? .46 : .84;
    const flip = el.firstElementChild.animate([
      {transform:face(from.down),offset:0}, {transform:face(from.down),offset:start},
      {transform:face(to.down),offset:end}, {transform:face(to.down),offset:1}
    ], options);
    flip.id = 'turn';
    active.push(flip);
    // Both planes used to be visible throughout the flight. Switch the
    // painted side at 90 degrees, including during the stock delay.
    const midpoint = (start + end) / 2;
    for (const side of ['front','back']) {
      const before = Number(side === (from.down ? 'back' : 'front'));
      active.push(el.querySelector('.' + side).animate([
        { opacity:before, offset:0, easing:'steps(1,end)' },
        { opacity:1-before, offset:midpoint },
        { opacity:1-before, offset:1 }
      ], options));
    }
  }
  flights.set(el, active);
  path.onfinish = () => { if (flights.get(el) === active) stopFlight(el); };
}
