'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S, setup } = require('./helpers');
const Table = require('../server/table');
const Online = require('../src/online');
const { onlineReaction } = require('../src/cpu-chat');

function table(hand, down = []) {
  const g = setup({ players:3, turn:2, rules:{format:'extreme'},
    hands:[['9S'], ['9H'], hand], downs:[[], [], down] });
  g.bots = [2];
  g.seats = ['a','b','cpu'];
  g.players[2].rp = .15;
  return g;
}

test('Extreme with three active seats refuses grouped or added invisible 4 after 8', () => {
  const g = table(['8H','4C']);
  const [eight, four] = g.players[2].hand;
  assert.equal(S.play(g,2,[eight.id,four.id]).ok,false);
  assert.equal(S.play(g,2,[eight.id]).ok,true);
  assert.equal(S.play(g,2,[four.id]).ok,false);
  assert.equal(Table.actor(g),1);
  assert.deepEqual(g.pile,[eight]);
});

test('CPU final blind 4 misses an 8, stays in hand and skips just one human', () => {
  const g = table(['8H'],['4C']);
  assert.ok(Table.cpuMove(g,2).ok);
  assert.equal(g.follow.rank,'8');
  const miss = Table.cpuMove(g,2).event;
  assert.equal(miss.matched,false);
  assert.equal(miss.hidden,false);
  assert.equal(miss.skipped,0);
  assert.equal(Table.actor(g),1);
  assert.equal(g.phase,'play');
  assert.deepEqual(g.players[2].hand,[miss.card]);
  assert.deepEqual(g.pile.map(c=>c.rank),['8']);
  for (const i of [0,1]) {
    const view = Online.fromView(Table.projectView(g,i));
    assert.equal(view.lastEvent.card.rank,'4');
    assert.equal(view.lastEvent.matched,false);
    assert.equal(view.players[view.bots[0]].hand.length,1);
  }
});

test('8 gives CPU a fresh turn with only two seats left, even at a three-seat table', () => {
  const g = table(['8H'],['4C']);
  g.players[0].out = true;
  assert.ok(Table.cpuMove(g,2).ok);
  assert.equal(Table.actor(g),2);
  assert.ok(!g.follow);
  assert.equal(Table.cpuMove(g,2).event.success,true);
  assert.deepEqual(g.pile.map(c=>c.rank),['8','4']);
});

test('both humans see the same bot react to a human burn, never a human impersonator', () => {
  const g = table(['8H']);
  g.lastEvent = {type:'play',pi:0,burned:true,cards:[{id:2,rank:'10'}]};
  for (const i of [0,1]) {
    const view = Online.fromView(Table.projectView(g,i));
    const reply = onlineReaction(view,view.lastEvent);
    assert.equal(view.seats[reply.seat],'cpu');
    assert.equal(reply.text,'Nice one');
    assert.equal(onlineReaction(view,{...view.lastEvent,hidden:true}),undefined);
    view.bots = [];
    assert.equal(onlineReaction(view,view.lastEvent),undefined);
  }
});
