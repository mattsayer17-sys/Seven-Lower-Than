'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S, setup, names } = require('./helpers.js');

test('Easy improves one slot, Medium and Hard plan the whole row', () => {
  for (const rp of [.4,.1,.02]) {
    const g = S.newGame({seed:1});
    const p = g.players[0];
    Object.assign(p, setup({hands:[['10S','2S','AS']],ups:[['3D','4C','5H']]}).players[0], {rp});
    g.phase = 'swap';
    S.cpuSwap(g,0);
    assert.deepEqual(names(p.up), rp === .4 ? ['10S','4C','5H'] : ['10S','2S','AS']);
  }
});

test('last blind risk depends on level and pile size, never the hidden rank', () => {
  for (const rp of [.4,.1,.02]) for (const large of [false,true]) for (const last of ['9H','5H']) {
    const g = setup({rules:{format:'classic'},hands:[[]],downs:[['9S',last]],pile:large?['3S','4D','5C','6S','6D']:[]});
    g.players[0].rp = rp;
    assert.ok(S.playBlind(g,0,g.players[0].down[0].id).ok);
    const wait = rp === .02 || (rp === .1 && large);
    assert.equal(S.cpuChoose(g,0).kind, wait ? 'done' : 'blind');
    assert.ok(S.cpuTurn(g,0).ok);
    if (wait) {
      assert.equal(g.turn,1);
      assert.deepEqual(names(g.players[0].down),[last]);
    }
  }
});

test('Hard chains a winning skip but avoids skipping into a forced pickup', () => {
  for (const last of ['AS','5D']) {
    const g = setup({rules:{format:'classic'}, hands:[['8D',last]]});
    g.players[0].rp = .02;
    assert.ok(S.cpuTurn(g,0).ok);
    assert.equal(g.pile[0].rank,last === 'AS' ? '8' : '5');
    if (last === 'AS') {
      assert.ok(S.cpuTurn(g,0).ok);
      assert.equal(g.winner,0);
    }
  }
});

test('Hard blocks a visible row and ignores concealed cards', () => {
  for (const blind of ['3C','AH']) {
    const g = setup({hands:[['3S','KD'],[]],ups:[[],['9H']],downs:[[],[blind]]});
    g.players[0].rp = .02;
    assert.deepEqual(S.cpuChoose(g,0).ids,[g.players[0].hand[1].id]);
  }
});

test('Hard sees four of a kind, saves spare burns and never mutates a table in planning', () => {
  const g = setup({hands:[['5D','QS']],pile:['QC','QD','QH'],rules:{transparentOn:true,transparentRank:'5'}});
  g.players[0].rp = .02;
  assert.deepEqual(S.cpuChoose(g,0).ids,[g.players[0].hand[1].id]);
  const h = setup({hands:[['10H','10S']],draw:['7C']});
  h.players[0].rp = .02;
  assert.equal(S.cpuChoose(h,0).ids.length,1);
  const m = setup({players:3,hands:[['3S','6D','KH']],rules:{custom:[{rank:'6',effect:'pickup'}]}});
  m.players[0].rp = .02;
  const before = JSON.stringify(m);
  S.cpuChoose(m,0);
  assert.equal(JSON.stringify(m),before);
});
