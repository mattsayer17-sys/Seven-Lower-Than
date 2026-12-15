'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S, setup } = require('./helpers.js');
const { applyAction } = require('../server/table.js');
const rules = { transparentOn:true, transparentRank:'4', custom:[{rank:'3',effect:'stinger'}], blindFollow:true };
function fixture(opts) {
  const g = setup({rules,...opts});
  g.seats = ['a','b'];
  let i = 0;
  for (const c of all(g)) c.id = i++;
  return g;
}
function all(g) {
  return [...g.draw,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];
}
const inventory = g => all(g).map(c=>c.id).sort((a,b)=>a-b);

for (const turn of [0,1]) for (const draw of [[],['8D']]) {
  test('Stinger blocks the hand despite invisible 4 on table, seat '+turn+', stock '+draw.length, () => {
    const g = fixture({turn,draw,hands:[['2C'],['2S']],ups:[['JH','4C'],['7H','4D']],downs:[['AS'],['AH']],pile:['6D','3H']});
    const p = g.players[turn], before = inventory(g);
    assert.equal(S.canPlayCard(g.rules,p.up[1],g.pile),true);
    assert.equal(S.playPool(g,p).includes(p.up[1]),false);
    assert.equal(S.cpuChoose(g,turn).kind,'pickup');
    const snapshot = JSON.stringify(g);
    for (const a of [{type:'play',ids:[p.up[1].id]}, {type:'blind',id:p.down[0].id}])
      assert.equal(applyAction(g,g.seats[turn],a).ok,false);
    assert.equal(JSON.stringify(g),snapshot);
    assert.equal(S.cpuTurn(g,turn).ok,true);
    assert.equal(p.up.length,2);
    assert.equal(p.hand.length,2);
    assert.equal(g.burned[0].rank,'3');
    assert.deepEqual(inventory(g),before);
  });
}

test('only a play emptying the hand may carry matching faces, never during a refill', () => {
  for (const draw of [[],['9S']]) for (const hand of [['QH'],['QH','QS'],['QH','JS']]) {
    const g = fixture({hands:[hand],ups:[['QC','QD']],downs:[['7H']],pile:['5S'],draw});
    const p = g.players[0], before = inventory(g);
    const ids = [p.hand[0].id,...p.up.map(c=>c.id)];
    const join = !draw.length && hand.every(c=>c[0]==='Q');
    assert.equal(applyAction(g,'a',{type:'play',ids:ids.slice(1)}).ok,false);
    assert.equal(S.cpuChoose(g,0).ids.includes(p.up[0].id),join);
    assert.equal(applyAction(g,'a',{type:'play',ids}).ok,join && hand.length===1);
    if (join && hand.length>1) assert.equal(applyAction(g,'a',{type:'play',ids:[...ids,p.hand[1].id]}).ok,true);
    if (!join) {
      assert.equal(S.play(g,0,[ids[0]]).ok,true);
      assert.equal(p.hand.length,hand.length-1+draw.length);
      assert.equal(p.up.length,2);
    } else assert.equal(S.zone(g,p),'down');
    assert.deepEqual(inventory(g),before);
  }
});

for (let h=1; h<=3; h++) for (let u=1; u<=4-h; u++) {
  test('optional matching play '+h+' hand + '+u+' up, every subset', () => {
    const deck = ['KS','KH','KD','KC'];
    for (let mask=0; mask < (1<<u); mask++) {
      const g = fixture({hands:[deck.slice(0,h)],ups:[deck.slice(h,h+u)],downs:[['6H']],pile:['5S']});
      const p = g.players[0], before = inventory(g);
      const faces = p.up.filter((_,i)=>mask & (1<<i));
      assert.deepEqual(S.cpuChoose(g,0).ids,[...p.hand,...p.up].map(c=>c.id));
      const ids = [...p.hand,...faces].map(c=>c.id);
      if (faces.length) assert.equal(S.play(g,0,ids.slice(1)).ok,false);
      assert.equal(applyAction(g,'a',{type:'play',ids}).ok,true);
      assert.equal(p.hand.length,0);
      assert.equal(p.up.length,u-faces.length);
      assert.deepEqual(inventory(g),before);
    }
  });
}

test('online race cannot skip the hand, stock or face-up stage', () => {
  for (const blocked of [{hands:[[],['3S']]},{ups:[[],['8C']]},{draw:['7C']}]) {
    const g = fixture({hands:[[],[]],downs:[['9S','5D'],['JH']],...blocked});
    if (g.draw.length) {
      assert.equal(S.playBlind(g,0,g.players[0].down[0].id).ok,false);
      continue;
    }
    assert.equal(S.playBlind(g,0,g.players[0].down[0].id).ok,true);
    const before = JSON.stringify(g);
    assert.equal(applyAction(g,'b',{type:'race',id:g.players[1].down[0].id}).ok,false);
    assert.equal(JSON.stringify(g),before);
  }
});
