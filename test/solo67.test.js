const test = require('node:test');
const assert = require('node:assert/strict');

test('Solo names stay distinct at a full table and swap tips respect the format', async () => {
  const {cpuNames,swapHint} = await import('../src/ui/solo67.mjs');
  assert.equal(new Set(cpuNames).size,4);
  const g = { phase:'swap', players:[{hand:[{rank:'10'}],up:[{rank:'3'},{rank:'5'}]}],
    rules:{ranks:{3:{effect:'stinger',power:3},5:{power:5}}} };
  assert.equal(swapHint(g),'Save a burn? Swap 10 for 5');
  for (const meta of [{tour:true},{online:true},{daily:'2026-12-25'},{lobby:true}]) {
    assert.equal(swapHint({...g,meta}),'');
  }
  assert.equal(swapHint({...g,online:true}),'');
  g.players[0].hand = [];
  assert.equal(swapHint(g),'');
});
