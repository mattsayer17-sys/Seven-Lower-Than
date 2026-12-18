'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/engine.js');
const T=require('../server/table.js');
const card=(rank,id=1,suit='S')=>({id,rank,suit});
function end(players=2){
  const g=S.newGame({players,rules:S.makeRuleset({format:'extreme'}),seed:51});
  Object.assign(g,{phase:'play',draw:[],seats:['a','b']});
  Object.assign(g.players[0],{hand:[],up:[],down:[card('5'),card('6',2)]});
  return g;
}
test('fixed formats and Joker matrix, two through five seats',()=>{
  assert.deepEqual(S.actionRanks(S.makeRuleset({format:'classic',jokers:true,skipOn:false})),['2','7','8','10']);
  for(const format of [undefined,'classic','house','unknown']){
    const rules=S.makeRuleset({format,jokers:true});
    assert.equal(rules.ranks.Joker,undefined);
    assert.equal(S.newGame({players:2,rules}).draw.length,34);
    assert.ok(!T.cleanRules({format,jokers:true}).jokers);
  }
  for(const n of [2,3,4,5]){
    const rules=end(n).rules;
    assert.deepEqual(S.actionRanks(rules),['2','3','4','7','8','10','Joker']);
    const joker=card('Joker',52,'X');
    for(const rank of S.RANK_LIST){
      assert.equal(S.canPlayCard(rules,joker,[card(rank)]),!['3','7'].includes(rank),rank);
      for(const suit of S.SUITS)assert.equal(S.canPlayCard(rules,card(rank,2,suit),[joker]),'HD'.includes(suit),rank+suit);
    }
    assert.equal(S.canPlayCard(rules,joker,[card('Joker',53,'X')]),true);
  }
});
test('Extreme accepts 8 and Joker from every zone and carries the demand forward',()=>{
  for(const rank of ['8','Joker']) for(const zone of ['hand','up','down']){
    const g=end();
    g.pile=[card(rank,rank==='8'?6:53,rank==='8'?'C':'X')];
    g.players[0][zone]=[card('Joker',52,'X'),card('5',8)];
    const r=T.applyAction(g,'a',zone==='down'?{type:'blind',id:52}:{type:'play',ids:[52]});
    assert.ok(r.ok,r.err);
    assert.equal(g.pile.at(-1)?.rank,'Joker');
    assert.equal(S.canPlayCard(g.rules,card('K',7,'C'),g.pile),false);
    assert.equal(S.canPlayCard(g.rules,card('K',7,'H'),g.pile),true);
  }
});
test('private black Stinger on Joker retained, next player learns no face',()=>{
  const g=end();
  g.pile=[card('Joker',52,'X')];
  g.players[0].down[0]=card('3');
  assert.ok(S.playBlind(g,0,1).event.hidden);
  assert.equal(g.players[0].hand.length,2);
  const v=T.projectView(g,1);
  assert.deepEqual(v.players[0].hand,[null,null]);
  assert.ok(!v.lastEvent.cards && !v.lastEvent.card);
  assert.equal(T.projectView(g,0).lastEvent.cards[0].rank,'3');
});
test('Joker plays from all three zones and AI chooses only red after it',()=>{
  for(const zone of ['hand','up','down']){
    const g=end();
    g.players[0][zone]=[card('Joker',52,'X'),card('5',4)];
    const r=zone==='down'?S.playBlind(g,0,52):S.play(g,0,[52]);
    assert.ok(r.ok);
    g.players[1].hand=[card('9',8,'C'),card('9',9,'H')];
    assert.deepEqual(S.cpuChoose(g,1).ids,[9]);
    assert.equal(S.play(g,1,[8,9]).ok,false);
    assert.ok(S.play(g,1,[9]).ok);
  }
});
test('either seat can win the race, final mismatch is public and keeps only that card',()=>{
  for(const next of [0,1]){
    const g=end(3);
    g.players[1].hand=[card('6',3)];
    S.playBlind(g,0,1);
    assert.ok(S.canAct(g,0)&&S.canAct(g,1));
    if(next){
      assert.ok(S.play(g,1,[3]).ok);
      assert.equal(S.playBlind(g,0,2).ok,false);
      assert.equal(g.players[0].down.length,1);
    }else{
      const ev=S.playBlind(g,0,2).event;
      assert.equal(ev.type,'follow');
      assert.equal(ev.matched,false);
      assert.equal(T.projectView(g,1).lastEvent.card.rank,'6');
      assert.deepEqual(g.players[0].hand.map(c=>c.rank),['6']);
      assert.deepEqual(g.pile.map(c=>c.rank),['5']);
      assert.equal(g.turn,1);
    }
  }
});

test('Extreme: a final Stinger tried after a 4 goes to hand and leaves the pile intact',()=>{
  for (const zone of ['hand','up','down']) {
    const g=end(), p=g.players[0], four=card('4',51), three=card('3',52), nine=card('9',53);
    g.pile=[nine];
    p.down=[three];
    p[zone].unshift(four);
    const move=zone==='down'?{type:'blind',id:51}:{type:'play',ids:[51]};
    assert.ok(T.applyAction(g,'a',move).ok);
    assert.equal(g.follow.rank,'4');
    const result=T.applyAction(g,'a',{type:'blind',id:52});
    assert.equal(result.event.matched,false);
    assert.equal(result.event.picked,undefined);
    assert.deepEqual(p.hand,[three]);
    assert.deepEqual(p.down,[]);
    assert.deepEqual(g.pile,[nine,four]);
    assert.equal(S.effectiveTop(g.rules,g.pile),nine);
    assert.equal(g.turn,1);
    assert.equal(g.follow,null);
    assert.equal(g.phase,'play');
    assert.equal(T.projectView(g,1).lastEvent.card.rank,'3');
    assert.deepEqual(T.projectView(g,1).players[0].hand,[null]);
  }
});

test('final 4 matches to win, but an illegal first flip still collects the pile',()=>{
  const g=end();
  g.players[0].down=[card('4',1),card('4',2,'D')];
  S.playBlind(g,0,1);
  assert.ok(S.playBlind(g,0,2).event.matched);
  assert.equal(g.winner,0);
  const h=end();
  h.pile=[card('9',3),card('4',4)];
  h.players[0].down=[card('5',1)];
  assert.equal(S.playBlind(h,0,1).event.picked,3);
  assert.equal(h.pile.length,0);
});

test('a held pickup returning to blind cards lets either seat act until a move commits',()=>{
  const g=end(3);
  g.seats=['a','b','c'];
  g.players[0].hand=[card('6',3)];
  g.players[1].hand=[card('9',4)];
  assert.ok(T.applyAction(g,'a',{type:'play',ids:[3]}).ok);
  assert.equal(g.follow?.rank,'6');
  assert.ok(S.canAct(g,0)&&S.canAct(g,1)&&!S.canAct(g,2));
  const other=structuredClone({...g,rng:null});
  assert.ok(T.applyAction(g,'a',{type:'blind',id:2}).event.matched);
  assert.ok(T.applyAction(other,'b',{type:'play',ids:[4]}).ok);
  assert.equal(T.applyAction(other,'a',{type:'blind',id:2}).ok,false);
});
test('three blind cards allow a second tap while Matt has not committed a move',()=>{
  const g=end(3);
  g.seats=['a','b','c'];
  g.players[0].down=[card('6',10),card('6',11,'D'),card('9',12)];
  assert.ok(T.applyAction(g,'a',{type:'blind',id:10}).event.success);
  assert.ok(S.canAct(g,1));
  assert.equal(T.projectView(g,0).follow.rank,'6');
  assert.ok(T.applyAction(g,'a',{type:'blind',id:11}).event.matched);
  assert.equal(g.players[0].down.length,1);
});
test('black Stingers cannot slip into the red response to a Joker via late adds',()=>{
  const g=end();
  g.pile=[card('Joker',52,'X'),card('4',9,'D')];
  g.players[0].hand=[card('3',1,'H'),card('3',2,'S'),card('3',3,'D'),card('3',4,'C')];
  assert.deepEqual(S.legalGroups(g,0).flat().map(c=>c.id),[1,3]);
  assert.equal(S.play(g,0,[1,2]).ok,false);
  assert.ok(S.play(g,0,[1]).ok);
  assert.equal(S.canAdd(g,0,g.players[0].hand.find(c=>c.id===2)),false);
  assert.equal(S.play(g,0,[3,2]).ok,false);
  assert.ok(S.play(g,0,[3]).ok);
  assert.equal(S.play(g,0,[4]).ok,false);
  g.players[1].hand=[card('3',11,'C')];
  assert.ok(S.play(g,1,[11]).ok);
});
