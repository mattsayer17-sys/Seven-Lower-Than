const {test} = require('node:test');
const assert = require('node:assert/strict');
const {challenge, recentForm} = require('../src/ui/dailychallenge.mjs');

test('Daily challenge has an actionable, anonymous, same-day target', () => {
  const rec = {res:'win', boardName:'Private', boardId:'Personal'};
  const now = '2027-01-01';
  const message = challenge(now, now, rec);
  assert.match(message, /fewer turns/);
  assert.match(message, /Choose Daily Deal before midnight UTC/);
  assert.equal(new URL(message.split('\n').pop()).href, 'https://playshiphead.com/');
  assert.doesNotMatch(message, /Private|Personal/);
  assert.doesNotMatch(challenge(now, now, {res:'mouse'}), /fewer turns/);
  assert.doesNotMatch(challenge(now, '2027-01-02', rec), /fewer turns|Same cards/);
  assert.equal(challenge(now, now, null), '');
});
test('Daily form shows the seven UTC days ending on the deal including gaps', () => {
  const form = recentForm({'2026-12-25':{res:'win'}, '2026-12-26':{res:'mouse'}, '2027-01-01':{res:'win'}}, '2027-01-01');
  assert.deepEqual(form.map(x=>x.result), ['L','','','','','','W']);
  assert.equal(form[6].label, 'Fr');
});
