// Solo preferences only. Pick from complete legal groups, never read another hand.
export function soloChoice(g, pi, base, engine) {
  const player = g.players[pi];
  if (base.kind !== 'play' || g.online || g.meta?.online || g.meta?.daily || g.meta?.tour ||
      g.meta?.lobby || g.follow || g.openingRank || g.repeats >= 2 ||
      g.turns - g.progressTurn >= 40 || player.rp !== .10 || g.rules.ranks.Joker) return base;
  const groups = engine.legalGroups(g,pi);
  if (groups.length < 2) return base;
  const plain = groups.filter(group => !engine.effect(g.rules,group[0]));
  const threat = g.players.some((p,i)=>i!==pi && !p.out && p.hand.length+p.up.length+p.down.length<=2);
  const effect = type => groups.find(group => engine.effect(g.rules,group[0]) === type);
  let choice;
  // Keep the engine's endgame and defensive choices when under pressure.
  if (threat || g.pile.length >= 6 || player.hand.length <= 1) return base;
  switch (player.name) {
    case 'Kit': // Unload matched ranks while there is room.
      // Drawing straight back to three can waste a pair. Prefer a group
      // only when it leaves at most two hand cards after the stock runs out.
      // Keep the engine's defence if a rival has reached the table cards.
      if (!g.draw.length && player.hand.length <= 5 && !g.players.some((p,i)=>i!==pi && !p.out && !p.hand.length))
        choice = plain.filter(a=>a.length>1 && a.length >= player.hand.length-2)
          .sort((a,b)=>b.length-a.length)[0];
      break;
    case 'Bea': // Save a spare ten for a later escape.
      if (g.draw.length && effect('burn')?.length>1 && base.ids.includes(effect('burn')[0].id))
        choice = effect('burn').slice(0,1);
      else if (g.draw.length && plain.length>1 && g.pile.length<4)
        choice = plain.slice().sort((a,b)=>engine.power(g.rules,a[0])-engine.power(g.rules,b[0]))[0];
      break;
    case 'Finn': // Push the next player high on a growing pile.
      if (g.pile.length>=4 && !g.draw.length) choice = plain.slice().sort((a,b)=>engine.power(g.rules,b[0])-engine.power(g.rules,a[0]))[0];
      break;
    case 'Tess': // Use skips to race through the last few cards.
      if (!g.draw.length) choice = effect('skip');
      break;
  }
  return choice ? {kind:'play',ids:choice.map(c=>c.id)} : base;
}
