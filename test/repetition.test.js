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

test('custom seed 52 plays out the repeating hands, preserves all cards and sends only the result to clients', () => {
  const rules = S.makeRuleset({transparentOn:true,custom:[
    {rank:'9',effect:'stinger'}, {rank:'J',effect:'reverse'}, {rank:'Q',effect:'again'}, {rank:'K',effect:'pickup'}
  ]});
  const g = S.newGame({rules,players:3,seed:52});
  g.seats = ['a','b','c'];
  g.players.forEach((p,i)=>S.cpuSwap(g,i));
  S.startPlay(g);
  while(g.phase==='play'){
    assert.ok(g.turns<2000);
    assert.ok(S.cpuTurn(g,g.turn).ok);
    assert.equal(new Set(allCardIds(g)).size,52);
    assert.equal(allCardIds(g).length,52);
  }
  assert.equal(g.stalemate,false);
  assert.equal(g.finished.length,3);
  assert.deepEqual(Table.places(g),g.finished);
  for (const i of g.players.keys()) {
    const v = Table.projectView(g,i);
    assert.ok(!('leads' in v) && !('progress' in v));
    const shadow = Online.fromView(v);
    assert.equal(shadow.stalemate,false);
    assert.equal(shadow.loser,(g.loser-i+3)%3);
  }
});

test('active people can choose a different move after eight identical leads and 1,500 turns',()=>{
  const g=setup({hands:[['3H','4C'],['6D','7S']],pile:['AS']});
  g.players[0].human=true;
  for(let i=0;i<10;i++){
    if(i===9) g.turns=1501;
    assert.ok(S.pickUp(g,0).ok);
    assert.equal(g.phase,'play');
    if(i<9){
      const hand=g.players[0].hand;
      g.pile.push(hand.splice(hand.findIndex(c=>c.rank==='A'),1)[0]);
      g.turn=0;
    }
  }
  assert.equal(g.repeats,10);
  assert.ok(S.legalGroups(g,g.turn).length>1);
  assert.equal(g.winner,null);
});

test('legacy interrupted results never award a local win',()=>{
  const g=setup({rules:{maxTurns:1},hands:[['6D','8C'],['4D']]});
  g.seats=['a','b'];
  assert.ok(S.play(g,0,[g.players[0].hand[0].id]).ok);
  assert.equal(g.phase,'play');
  Object.assign(g,{phase:'over',stalemate:true});
  for(let i=0;i<2;i++){
    const v=Table.projectView(g,i);
    const shadow=Online.fromView({...v,finished:[0,1],winner:0,loser:1});
    assert.equal(shadow.legacyRanked,true);
    assert.equal(Online.fromView(v).legacyRanked,false);
    assert.equal(shadow.winner,null);
    assert.equal(shadow.loser,null);
    assert.deepEqual(shadow.finished,[]);
  }
});

test('server storage and every rotated device agree on the same order after a leaver',()=>{
  for(let n=2;n<=5;n++){
    const g=setup({players:n});
    g.seats=Array.from({length:n},(_,i)=>'id'+i);
    Object.assign(g,{phase:'over',left:[0],finished:g.players.map(p=>p.id),winner:0,loser:n-1});
    const order=Table.places(g).map(i=>g.seats[i]);
    assert.equal(order[0],'id1');
    assert.equal(order.at(-1),'id0');
    for(let i=0;i<n;i++){
      const view=Table.projectView(g,i), shadow=Online.fromView(view);
      assert.deepEqual(shadow.finished.map(j=>shadow.seats[j]),order);
      assert.equal(shadow.seats[shadow.winner],order[0]);
      assert.equal(shadow.seats[shadow.loser],order.at(-1));
    }
  }
});
