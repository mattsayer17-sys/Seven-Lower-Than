// Only the counted record can set a target. Never include profile or board identifiers.
export function challenge(day, today, record) {
  if (!record) return '';
  const target = day !== today ? 'That deal has closed. Try the new Daily Deal.'
    : record.res === 'win' && !record.stalemate ? 'Same cards. Can you win in fewer turns?'
    : 'Same cards. Can you beat the computer?';
  return target + (day === today ? '\nChoose Daily Deal before midnight UTC and send me your score.' : '') +
    '\nhttps://playshiphead.com';
}

export function recentForm(daily, day) {
  const end = Date.parse(day + 'T00:00:00Z');
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(end - (6 - i) * 86400000);
    const record = daily[date.toISOString().slice(0, 10)];
    const label = ['Su','Mo','Tu','We','Th','Fr','Sa'][date.getUTCDay()];
    const result = !record ? '' : record.res === 'win' ? 'W' : record.res === 'mouse' ? 'L' : 'S';
    return { label, result };
  });
}

// Use only prior official results. Practice and today's score cannot move the goal.
export function soloTarget(daily, day) {
  const dates = Object.keys(daily).filter(k => /^\d{4}-\d\d-\d\d$/.test(k) && k < day).sort().reverse();
  const wins = dates.map(k => daily[k]).filter(d => d?.res === 'win' && !d.stalemate &&
    Number.isSafeInteger(d.turns) && d.turns > 0).map(d => d.turns);
  const recent = wins.slice(0, 5).sort((a,b) => a-b);
  const mid = Math.floor(recent.length / 2);
  const target = recent.length ? Math.ceil((recent[mid] + recent[Math.floor((recent.length - 1) / 2)]) / 2) : null;
  const best = wins.reduce((a,b) => Math.min(a,b), Infinity);
  const d = daily[day];
  const win = d?.res === 'win' && !d.stalemate && d.turns > 0;
  const goal = target ? 'Win in ' + target + ' turns or fewer' : 'Win your first Daily Deal';
  const record = win && d.turns < best;
  const met = win && (!target || d.turns <= target);
  const headline = record ? (target ? 'New personal best' : 'First Daily win') :
    met ? 'Solo target met' : 'Solo target';
  return { goal, headline, target, record, met, best: wins.length ? best : null, dates };
}

export function shareForm(daily, day) {
  const marks = { W: '\u{1F7E9}', L: '\u{1F7E5}', S: '\u{1F7E8}', '': '\u2B1C' };
  return recentForm(daily, day).map(d => marks[d.result]).join('');
}
