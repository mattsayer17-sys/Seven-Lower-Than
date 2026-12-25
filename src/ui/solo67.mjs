// Keep the same cast on rematches. Ratings and records still belong to difficulty levels.
export const cpuNames = ['Kit', 'Bea', 'Finn', 'Tess'];

export function swapHint(g) {
  if (g.phase !== 'swap' || g.online || g.meta?.online || g.meta?.daily ||
      g.meta?.tour || g.meta?.lobby || g.rules.ranks.Joker) return '';
  const me = g.players[0];
  if (!me.hand.some(c => c.rank === '10')) return '';
  const low = me.up.find(c => {
    const rule = g.rules.ranks[c.rank];
    return rule && !rule.effect && rule.power <= 6;
  });
  return low ? 'Save a burn? Swap 10 for ' + low.rank : '';
}
