export function tableStory(g, localName) {
  if (g.left?.length || g.stalemate || !g.roundStats) return '';
  const winner = g.finished[0];
  const name = i => i === 0 ? localName : g.players[i].name;
  const s = g.roundStats[winner];
  if (!s) return '';
  if (s.biggest >= 10) return name(winner) + ' picked up ' + s.biggest + ' cards and still won!';
  if (s.blindMisses >= 2) return name(winner) + ' missed ' + s.blindMisses + ' blind flips and still won!';
  for (const [key, minimum, describe] of [
    ['stingerPlays', 2, n => ' played ' + n + ' stingers!'],
    ['burns', 3, n => ' burned the pile ' + n + ' times!'],
    ['biggest', 10, n => ' picked up ' + n + ' cards in one go!'],
    ['skips', 3, n => ' skipped ' + n + ' turns with skip cards!']
  ]) {
    const best = Math.max(...g.roundStats.map(row => row[key] || 0));
    if (best >= minimum) return name(g.roundStats.findIndex(row => row[key] === best)) + describe(best);
  }
  return '';
}

// This is a local best-of-three, never a lifetime or server total.
export function currentSet(g, duel) {
  if (!g.online || !g.matchCode || duel?.code !== g.matchCode || g.players.length !== 2 ||
      g.bots?.length || g.left?.length || g.stalemate) return null;
  return [duel.w, duel.l];
}
