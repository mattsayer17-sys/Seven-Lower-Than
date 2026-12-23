const test = require('node:test');
const assert = require('node:assert/strict');
const {buildSync} = require('esbuild');
const {outputFiles} = buildSync({entryPoints:[require.resolve('../src/ui/friends.js')],
  bundle:true, external:['./dom.js','./feedback.js'], platform:'node', format:'cjs', write:false});
const mod = {exports:{}};
require('node:vm').runInNewContext(outputFiles[0].text, {
  module:mod, require:()=>({})
});
const {recordDuel} = mod.exports;

test('1v1 sets survive rematches and finish once, with no effect on official totals', () => {
  const h = {w:18,l:10}, p = {h2h:{'h:them':h}};
  function round(code, winner, extras={}) {
    p.onlineResults = [code];
    return recordDuel(p,{online:true,players:[{},{}],seats:['me','them'],
      matchCode:code,finished:[winner,1-winner],...extras});
  }
  assert.equal(round('A',0).w,1);
  assert.equal(round('A',0).w,1);
  for (const extras of [{stalemate:true},{left:[1]},{bots:[1]},{players:[{},{},{}]}])
    assert.equal(round('skip',0,extras),undefined);
  assert.equal(round('B',1).l,1);
  assert.equal(round('C',1).setsLost,1);
  assert.equal(round('C',1).setsLost,1);
  assert.equal(round('D',0).l,0);
  assert.equal(round('E',0).setsWon,1);
  assert.equal(h.duel.setsLost,1);
  assert.deepEqual([h.w,h.l],[18,10]);
});
