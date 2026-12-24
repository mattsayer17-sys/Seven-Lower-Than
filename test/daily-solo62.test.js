const { test } = require('node:test');
const assert = require('node:assert/strict');
const helpers = import('../src/ui/dailychallenge.mjs');
const day = '2026-12-24';
const win = turns => ({ res:'win', turns });
test('solo target is stable, private and bounded by the last five wins', async () => {
  const { soloTarget } = await helpers;
  const daily = { '2026-12-25':win(1), '2026-12-23':win(52), '2026-12-22':win(41), '2026-12-21':{res:'mouse', turns:10} };
  assert.equal(soloTarget(daily,day).target,47);
  daily[day] = win(47);
  assert.equal(soloTarget(daily,day).met,true);
  assert.equal(soloTarget(daily,day).record,false);
  for (let i=0;i<4;i++) daily['2026-12-'+(20-i)] = win(31+i);
  assert.equal(soloTarget(daily,day).target,33);
  assert.equal(soloTarget(daily,day).best,31);
});
test('first solo win sets a record, share contains only seven result marks', async () => {
  const { soloTarget, shareForm } = await helpers;
  const daily = { [day]:{ ...win(40),boardName:'secret' }, '2026-12-22':{res:'mouse'} };
  assert.equal(soloTarget(daily,day).record,true);
  assert.equal(soloTarget(daily,day).target,null);
  assert.equal(shareForm(daily,day),'\u2B1C'.repeat(4)+'\u{1F7E5}\u2B1C\u{1F7E9}');
});
