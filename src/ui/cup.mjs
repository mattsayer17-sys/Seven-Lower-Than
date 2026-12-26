const empty = () => ({burns:0, skips:0, biggest:0, taken:0, played:0});
export function observe(g, e) {
  const stats = g.roundStats ||= g.players.map(empty);
  const s = stats[e.pi];
  if (!s) return;
  if (e.burned) s.burns++;
  if (e.type === 'blind' && e.success === false) s.blindMisses = (s.blindMisses || 0) + 1;
  if (e.type !== 'pickup' && e.success !== false) {
    for (const card of e.cards || []) {
      if (g.rules?.ranks?.[card?.rank]?.effect === 'stinger') s.stingerPlays = (s.stingerPlays || 0) + 1;
    }
  }
  s.skips += e.skippedAll?.length || Number(e.skipped != null);
  if (e.cards?.length && e.type !== 'pickup' && e.success !== false) s.played += e.cards.length;
  function take(p,n) {
    if (!p || !(n > 0)) return;
    p.biggest = Math.max(p.biggest,n);
    p.taken += n;
  }
  if (e.type === 'pickup') take(s,e.count);
  if (e.type === 'blind' && !e.success) take(s,e.picked);
  if (e.forced) take(stats[e.forced.pi],e.forced.count);
}

export function duel(h,g,i,won) {
  if (g.left?.length || g.players.length !== 2 || g.meta.daily) return;
  const d = h.form ||= {run:0, burns:[0,0], piles:[0,0]};
  d.run = won ? Math.max(0,d.run)+1 : Math.min(0,d.run)-1;
  [0,i].forEach((seat,j)=>{
    const s = g.roundStats?.[seat] || empty();
    d.burns[j] += s.burns;
    d.piles[j] = Math.max(d.piles[j],s.biggest);
  });
}
export function formLine(d) {
  if (Math.abs(d?.run) === 1) return d.run > 0 ? 'Won the last hand' : 'Lost the last hand';
  return d ? (d.run > 0 ? 'Won ' : 'Lost ') + Math.abs(d.run) + ' in a row' : '';
}

export function honour(g) {
  const s = g.roundStats?.[0];
  if (!s || g.left?.length) return '';
  const win = g.finished[0] === 0;
  const leads = key => s[key] && g.roundStats.slice(1).every(q=>q[key]<s[key]);
  if (win && s.biggest>=10) return 'Escape Artist · Won after picking up '+s.biggest;
  if (win && !s.taken) return 'Untouchable · Won without picking up';
  if (leads('skips') && s.skips>=2) return 'Leapfrog · Skipped '+s.skips+' turns';
  if (leads('burns')) return 'Arsonist · Most burns ('+s.burns+')';
  if (leads('taken')) return 'Bin Collector · Picked up '+s.taken+' cards';
  if (g.loser===0 && g.players[0].up.length===3 && g.players[0].hand.length) return 'Absolute Shiphead · Stranded in hand';
  return '';
}

// One rolling solo cup per UTC date. Losing never resets progress.
export function cup(p, day) {
  const rotation = Math.floor(Date.parse(day)/86400000)%3;
  const goals = [
    ['Burn twice','burns',2], ['Skip 3 turns','skips',3], ['Play 25 cards','played',25]
  ];
  const [label,key,target] = goals[rotation];
  const c = p.cup?.day===day ? p.cup : {day,stage:0,n:0};
  const detail = ['Finish a solo game',label+' ('+c.n+'/'+target+')','Win a solo game','Cup won'][c.stage];
  return {...c,key,target,detail};
}
export function advanceCup(p,g,day) {
  if (g.meta.daily || g.meta.online || g.meta.tour || g.meta.lobby || g.stalemate || g.left?.length) return;
  const {stage,n,key,target} = cup(p,day);
  if (stage===3) return;
  const total = n + (g.roundStats?.[0]?.[key] || 0);
  const passed = stage===0 || (stage===1 ? total>=target : g.finished[0]===0);
  p.cup = {day,stage:stage+Number(passed),n:passed?0:total};
  if (passed) p.cupXP = (p.cupXP||0)+(stage===2?20:5);
  const next = cup(p,day);
  return next.stage===3 ? 'Solo Cup won · +20 XP' :
    'Solo Cup '+(next.stage+1)+'/3 · '+next.detail;
}
