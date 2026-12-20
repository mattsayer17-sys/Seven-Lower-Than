'use strict';

// Solo only. The speaker is the player affected, or a spectator for human plays.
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

module.exports = { reaction };
