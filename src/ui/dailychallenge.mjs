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
