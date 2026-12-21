'use strict';

// Seat zero selects the spectator lines for a human play.
function reaction(ev) {
  const seat = ev.forced ? ev.forced.pi : ev.pi;
  const say = (chance, own, watching) => ({ seat, chance, lines: seat ? own : watching });
  if (ev.stung) return say(.65, ['😬', 'Ouch', 'Who let the bees in?'], ['😂', 'Unlucky!']);
  if (ev.burned) return say(.35, ['🔥', 'Toast anyone?'], ['👏', '🔥', 'Nice one', 'Extra crispy!']);
  const count = ev.forced ? ev.forced.count : ev.type === 'pickup' ? ev.count : ev.type === 'blind' ? ev.picked : 0;
  if (count >= 8) return say(.6, ['😭', '🤡', 'I need a bag!'], ['😬', 'Unlucky!']);
  if (ev.type === 'blind') {
    if (ev.success) return say(.3, ['😬'], ['👏', '❤️', 'What a flip!']);
    return say(.45, ['🤡'], ['😬', 'Ouch']);
  }
}

// Only real bot seats may speak. Use public events so rotated clients can
// choose the same line without sending messages or widening the chat list.
function onlineReaction(g, ev) {
  const bots = (g.bots || []).filter(i => i > 0 && !g.players[i].out);
  if (!bots.length || ev.hidden || ev.done) return;
  const affected = ev.forced?.pi ?? ev.pi;
  const own = bots.includes(affected);
  const response = reaction({ ...ev, pi: own ? affected : 0,
    forced: ev.forced && { ...ev.forced, pi: own ? affected : 0 } });
  const card = ev.card || ev.cards?.[0];
  const skipped = bots.find(i => (ev.skippedAll || [ev.skipped]).includes(i));
  const lines = response?.lines || (ev.skipped != null ? (skipped ? ['😬', 'Ouch'] : ['😂', 'Unlucky!']) :
    ev.type === 'pickup' ? (own ? ['Ouch'] : ['Unlucky!']) :
    ev.type === 'play' && ev.cards?.length > 1 && !own ? ['Nice one', '👏'] : null);
  if (!lines) return;
  const seat = skipped ?? (own ? affected : bots[0]);
  return { seat, text: lines[(card?.id ?? ev.count ?? 0) % lines.length] };
}

module.exports = { reaction, onlineReaction };
