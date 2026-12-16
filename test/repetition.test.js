'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S, setup, allCardIds } = require('./helpers.js');
const Table = require('../server/table.js');
const Online = require('../src/online.js');

test('a repeated lead changes CPU strategy without changing legal groups or exposing cards', () => {
  const g = setup({hands:[['3H','6D','9S'],['4S']]});
  g.players[0].rp = 0;
  const legal = S.legalGroups(g,0);
  const first = S.cpuChoose(g,0).ids;
  g.repeats = 3;
  const next = S.cpuChoose(g,0).ids;
  assert.notDeepEqual(first,next);
  assert.deepEqual(S.legalGroups(g,0),legal);
  assert.ok(S.play(g,0,next).ok);
  assert.equal(g.repeats,0);
});

test('same cards after a pickup count again, any stock progress resets the count', () => {
  const g = setup({hands:[['3H'],['4D']],pile:['AS']});
  g.draw.push({id:555,rank:'5',suit:'D'});
  const pickup = () => {
    assert.ok(S.pickUp(g,0).ok);
    assert.equal(g.phase,'play');
    const h=g.players[0].hand;
    g.pile.push(h.splice(h.findIndex(c=>c.rank==='A'),1)[0]);
    g.turn=0;
  };
  pickup(); pickup();
  assert.equal(g.repeats,2);
  g.players[1].hand.push(g.draw.pop());
  pickup();
  assert.equal(g.repeats,1);
  assert.equal(g.leads.length,1);
});

test('custom seed 52 settles the repeating hands, preserves all cards and sends only the result to clients', () => {
  const rules = S.makeRuleset({transparentOn:true,custom:[
    {rank:'9',effect:'stinger'}, {rank:'J',effect:'reverse'}, {rank:'Q',effect:'again'}, {rank:'K',effect:'pickup'}
  ]});
  const g = S.newGame({rules,players:3,seed:52});
  g.seats = ['a','b','c'];
  g.players.forEach((p,i)=>S.cpuSwap(g,i));
  S.startPlay(g);
  while(g.phase==='play'){
    assert.ok(g.turns<220);
    assert.ok(S.cpuTurn(g,g.turn).ok);
    assert.equal(new Set(allCardIds(g)).size,52);
    assert.equal(allCardIds(g).length,52);
  }
  assert.ok(g.repeatedFinish && g.stalemate);
  assert.equal(new Set(g.finished).size,3);
  const left = g.players.map(p=>p.hand.length+p.up.length+p.down.length);
  assert.equal(left[g.loser],Math.max(...left));
  for (const i of g.players.keys()) {
    const v = Table.projectView(g,i);
    assert.ok(!('leads' in v) && !('progress' in v));
    const shadow = Online.fromView(v);
    assert.equal(shadow.repeatedFinish,true);
    assert.equal(shadow.seats[shadow.loser],g.seats[g.loser]);
  }
});
