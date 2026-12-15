'use strict';
// Only portable game state belongs in a backup. Session tokens, consent,
// analytics IDs and device-only hints must stay on their original device.
const keys = Object.freeze(['ms.profiles', 'ms.settings', 'ms.stats']);
function portable(data) {
  const out = {};
  for (const k of keys) if (typeof data?.[k] === 'string') out[k] = data[k];
  return out;
}
module.exports = { keys, portable };
