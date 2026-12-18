import Shed from '../engine.js';

// Keep a short run of public plays, including extra turns after burns. Positions come from the same
// engine states as live play. Never put hidden faces, IDs or messages in a clip.
const games = new WeakMap();
function face(c) {
  return !c.hidden && (c.rank==='Joker' || Shed.RANK_LIST.includes(c.rank) && ['H','S','D','C'].includes(c.suit))
    ? { rank: c.rank, suit: c.suit } : null;
}

function snapshot(g, layout) {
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
  return {cards, width:model.cw,L,burned:g.burned.length};
}

export function carryReplay(oldGame, fresh) {
  const state=games.get(oldGame);
  if (state) games.set(fresh,{...state,table:null});
}

export function watchTable(g, layout, statusText) {
  if (g.phase !== 'play' || g.meta?.tour || g.draw.length) return;
  const state = games.get(g) || {};
  if (state.event === g.lastEvent && state.table) return;
  const ev = g.lastEvent;
  const played = ev?.type === 'follow' ? [ev.card] : ev?.cards;
  const before = state.table;
  state.table = snapshot(g,layout);
  state.table.prompt = statusText();
  const history = state.history || [];
  let move;
  if (before && !ev?.hidden && played?.length && played.every(c=>c && face(c)) &&
      (ev.burned || played.every(c=>g.pile.slice(-played.length).some(t=>t.id===c.id)))) {
    const pool = before.cards.filter(c=>c.seat===ev.pi);
    const moves = played.map(c=>{
      // An opponent's hidden hand has no public identity until it lands.
      let i = pool.findIndex(p=>p.id===c.id);
      if (i<0) i = pool.findIndex(p=>p.down && p.zone===(ev.type==='play'?'hand':'down'));
      const from = i<0 ? null : pool.splice(i,1)[0];
      const to = ev.burned ? {cx:before.L.pileX,cy:before.L.centerCy,rot:0,s:1,face:face(c)}
        : state.table.cards.find(p=>p.seat===-1 && p.id===c.id);
      return {from,to};
    });
    if (moves.every(x=>x.from && x.to)) move = {before,moves,seat:ev.pi,burn:ev.burned};
  }
  // Done ends a follow-up opportunity without moving any cards.
  // A replay begins at the last opposing play. Only trim completed turns,
  // never a long winning run of skips, burns, matches and follow-up cards.
  if (move) {
    const previous=history.at(-1);
    state.history = previous && previous.seat!==move.seat ? [previous,move] : [...history,move];
  } else state.history=history;
  state.layout = layout;
  state.event = ev;
  games.set(g,state);
}

export function rememberPlay(g, ev) {
  const state = games.get(g);
  if (!state || !ev || ev.hidden || ev.done || !g.players[ev.pi]?.out) return;
  const played = ev.type === 'follow' ? [ev.card] : ev.cards;
  if (!played?.length || !played.every(c=>c && face(c))) return;
  const blind = ev.type === 'blind' || ev.type === 'follow';
  const history = state.history;
  let start = history.length-1;
  while (start>0 && history[start].seat===ev.pi) start--;
  const moment = { ...state.table, moves:history.slice(start), after:snapshot(g,state.layout),
    mine: ev.pi === 0, seat:ev.pi, blind, played:played.map(face), burnedOut:!!ev.burned };
  if (moment.mine) state.mine = moment;
  if (g.phase === 'over') state.end = moment;
}

export function lastCard(g, profileName) {
  if (g.phase !== 'over' || g.stalemate || g.meta?.tour || g.left?.includes(0)) return null;
  const state = games.get(g);
  const lost = g.loser === 0;
  const moment = lost ? state?.end : state?.mine;
  if (!moment) return null;
  const place = g.finished.indexOf(0) + 1;
  const name = profileName && !/^(you|player 1)$/i.test(profileName)
    ? profileName : g.replayName || profileName || g.players[0].name;
  const you = !name || name === 'You';
  return { ...moment, name:you?'YOU':name,
    seats:g.players.map((p,i)=>i ? p.name : 'You'),
    lost, result:lost ? (you?'LOSE':'LOSES') : place===1 ? (you?'WIN':'WINS') :
      place + (place===2?'ND':place===3?'RD':'TH'),
    daily:!!g.meta?.daily };
}
