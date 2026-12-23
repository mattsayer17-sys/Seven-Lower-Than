const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../src/engine.js');

test('three-seat Extreme: a single 8 skips exactly one seat and only the next player can lay a 4', () => {
  for (const pi of [0,1,2]) {
    const g = E.newGame({players:3, rules:E.makeRuleset({format:'extreme'}), seed:12});
    E.startPlay(g);
    g.turn = pi;
    g.openingRank = null;
    g.draw = [];
    const next = (pi+2)%3, skipped = (pi+1)%3;
    g.players.forEach((p,i) => {
      p.hand = [{id:100+i,rank:'4',suit:['H','C','S'][i]}, {id:200+i,rank:'K',suit:['H','C','S'][i]}];
    });
    g.players[pi].hand.push({id:300,rank:'8',suit:'D'});
    assert.equal(E.play(g,pi,[300,100+pi]).ok,false);
    assert.deepEqual(E.play(g,pi,[300]).event.skippedAll,[skipped]);
    assert.equal(g.turn,next);
    for (const i of [pi, skipped]) assert.equal(E.play(g,i,[100+i]).ok,false);
    assert.equal(E.play(g,next,[100+next]).ok,true);
    assert.equal(E.effectiveTop(g.rules,g.pile).rank,'8');
    assert.equal(g.turn,pi);
  }
});
