import Shed from '../engine.js';

// One local point of view. Keep only table geometry and visible faces.
// Never copy chat, account details, or the faces of hidden cards.
const games = new WeakMap();
function face(c) {
  return !c.hidden && Shed.RANK_LIST.includes(c.rank) && ['H','S','D','C'].includes(c.suit)
    ? { rank: c.rank, suit: c.suit } : null;
}

export function watchTable(g, layout) {
  if (g.phase !== 'play' || g.meta?.tour || g.draw.length) return;
  const state = games.get(g) || {};
  if (state.event === g.lastEvent && state.table) return;
  const model = {game:g,ui:{sel:[],swapSel:null}};
  const {pos,L} = layout(model,true);
  const cards = [];
  function add(c,seat) {
    const p = pos[c.id];
    if (!p) return;
    cards.push({...p,seat,id:p.down ? null : c.id,face:p.down ? null : face(c)});
  }
  g.pile.slice(-5).forEach(c=>add(c,-1));
  g.burned.slice(-4).forEach(c=>add(c,-2));
  g.players.forEach((p,i)=>[...p.hand,...p.up,...p.down].forEach(c=>add(c,i)));
  cards.sort((a,b)=>a.z-b.z);
  const lead = g.lastEvent;
  const top = g.pile.at(-1);
  const previous = top && lead?.cards?.length === 1 && lead.cards[0].id === top?.id ? lead.pi : null;
  const origin = previous == null ? null : state.table?.cards.find(c=>c.seat===previous && c.id===top.id)
    || state.table?.cards.find(c=>c.seat===previous && c.zone===(lead.type==='blind'?'down':'hand'));
  state.table = { cards, previous, origin, width:model.cw, y:L.centerCy, status:L.statusY, burn:L.burnX,
    burned:g.burned.length, pile:g.pile.length };
  state.event = lead;
  games.set(g,state);
}

export function rememberPlay(g, ev) {
  const state = games.get(g);
  if (!state || !ev || ev.hidden || ev.done || !g.players[ev.pi]?.out) return;
  const played = ev.type === 'follow' ? [ev.card] : ev.cards;
  if (!played?.length || !played.every(c=>c && face(c))) return;
  const blind = ev.type === 'blind' || ev.type === 'follow';
  const moment = { ...state.table, mine: ev.pi === 0, seat:ev.pi, blind, played:played.map(face), burnedOut:!!ev.burned };
  if (moment.mine) state.mine = moment;
  if (g.phase === 'over') state.end = moment;
}

export function lastCard(g) {
  if (g.phase !== 'over' || g.stalemate || g.meta?.tour || g.left?.includes(0)) return null;
  const state = games.get(g);
  const lost = g.loser === 0;
  const moment = lost ? state?.end : state?.mine;
  if (!moment) return null;
  const place = g.finished.indexOf(0) + 1;
  return { ...moment, lost, result: lost ? 'YOU LOSE' : place === 1 ? 'YOU WIN' : 'YOU FINISHED ' + place + (place === 2 ? 'ND' : place === 3 ? 'RD' : 'TH'),
    mode: g.meta?.daily ? (g.meta.counted ? 'DAILY DEAL' : 'DAILY PRACTICE') : g.online ? 'ONLINE' : 'SOLO' };
}
