import Shed from '../engine.js';

// A blind match can stay open even though another seat can already play.
// Resolve only skip previews on a shallow copy. Skip resolution changes no cards.
export function skipCue(g) {
  if (g.phase !== 'play' || g.players.length < 3) return null;
  let ev = g.lastEvent, turn = g.turn;
  if (g.follow) {
    if (Shed.effect(g.rules, g.follow.last) !== 'skip') return null;
    const preview = { ...g };
    ev = Shed.followDone(preview, g.follow.pi).event;
    turn = preview.turn;
  }
  if (ev?.skipped == null || ev.burned) return null;
  const skipped = ev.skippedAll || [ev.skipped];
  const name = i => {
    if (i === 0) return 'You';
    const letters = Array.from(g.players[i].name);
    return letters.length > 9 ? letters.slice(0,8).join('') + '\u2026' : letters.join('');
  };
  const subject = skipped.length === 1 ? (skipped[0] === 0 ? "You are" : name(skipped[0])) :
    skipped.includes(0) ? 'You +' + (skipped.length - 1) : skipped.length + ' players';
  const next = turn === 0 ? 'Your turn' : name(turn) + ' to play';
  const count = ev.count || ev.cards?.length || 1;
  const rank = g.pile.at(-1)?.rank;
  if (count > 1 && rank && !g.online && !g.meta?.online && turn === ev.pi)
    return {turn, skipped, text: count + '×' + rank + ' · ' + name(turn) + (turn === 0 ? ' play again' : ' plays again')};
  return {turn, skipped, text: subject + ' skipped \u00b7 ' + next};
}
