'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { S, setup, cards } = require('./helpers.js');
const P = require('../src/presets.js');
const M = require('../src/rules-meta.js');
const T = require('../server/table.js');

function roundTrip(opts) {
  const decoded = P.decode(P.encode(opts));
  assert.ok(decoded.ok, JSON.stringify(opts) + ': ' + decoded.error);
  assert.ok(P.same(decoded.opts, opts));
  assert.deepEqual(S.makeRuleset(T.cleanRules(opts)).ranks, S.makeRuleset(opts).ranks);
  return decoded.opts;
}

test('codes and server accept every distinct assignment of invisible and skip', () => {
  for (const transparentRank of M.PICKABLE) for (const skipRank of M.PICKABLE) {
    if (transparentRank === skipRank) continue;
    roundTrip({transparentOn:true, transparentRank, skipOn:true, skipRank});
  }
  roundTrip({skipOn:true, skipRank:'4', transparentOn:false, transparentRank:'5'});
  assert.throws(() => T.cleanRules({skipOn:true, skipRank:'4', transparentOn:true, transparentRank:'4'}));
});

test('seven under invisible cards blocks 10 but allows 2 for human, CPU and server', () => {
  for (const inv of M.PICKABLE) for (const depth of [1,2,3]) {
    const rules = roundTrip({transparentOn:true,transparentRank:inv,lowerRank:'A',sevensLower:false});
    const g = setup({rules,pile:['7S',...['D','H','C'].slice(0,depth).map(s=>inv+s)],hands:[['10S','2S'],['5H']]});
    g.seats = ['one','two'];
    g.players[0].hand.forEach((c,i)=>{c.id=i;});
    assert.equal(S.play(g,0,[0]).ok,false);
    assert.deepEqual(S.cpuChoose(g,0).ids,[1]);
    assert.equal(T.applyAction(g,'one',{type:'play',ids:[0]}).ok,false);
    assert.ok(T.applyAction(g,'one',{type:'play',ids:[1]}).ok);
    assert.equal(S.effectiveTop(g.rules,g.pile).rank,'2');
  }
});

test('all stinger and invisible pairs enforce the same restriction for humans, bots and server moves', () => {
  for (const st of M.PICKABLE) for (const inv of M.PICKABLE) {
    if (st === inv) continue;
    const opts = roundTrip({sevensLower:false, transparentOn:true, transparentRank:inv, custom:[{rank:st,effect:'stinger'}]});
    const g = setup({rules:opts, pile:[st+'S',inv+'S',inv+'H'], hands:[['2S','10S',inv+'C'],[st+'D','2D','10D']]});
    g.seats = ['one','two'];
    g.players.forEach((p,i) => p.hand.forEach((c,j) => {c.id = 3*i+j;}));
    const allowed = S.RANK_LIST.filter(rank => S.canPlayCard(g.rules, {rank,suit:'D'}, g.pile));
    assert.deepEqual(allowed.sort(), [inv,st].sort());
    assert.equal(S.effectiveTop(g.rules,g.pile).rank,st);
    assert.deepEqual(S.cpuChoose(g,0).ids,[2]);
    for (const id of [0,1]) assert.equal(T.applyAction(g,'one',{type:'play',ids:[id]}).ok,false);
    assert.ok(T.applyAction(g,'one',{type:'play',ids:[2]}).ok);
    assert.equal(S.effectiveTop(g.rules,g.pile).rank,st);
    assert.ok(T.cpuMove(g,1).ok);
    assert.equal(g.pile.at(-1).rank,st);
    assert.equal(S.cpuChoose(g,0).kind,'pickup');
    assert.ok(T.cpuMove(g,0).ok);
    assert.deepEqual(g.burned.map(c=>c.rank),[st,st]);
    assert.equal(g.players[0].hand.filter(c=>c.rank===inv).length,3);
  }
});

test('all builder actions survive save and server validation and resolve on the table', () => {
  for (const effect of [...S.EFFECTS,'none']) {
    const change = M.applyChange({skipOn:true}, {type:'addCustom',rank:'Q',effect});
    assert.ok(change.ok,effect);
    const rules = roundTrip(change.opts);
    const g = setup({players:3, rules, hands:[['QS','6H'],['3S'],['4D']],pile:['5C']});
    assert.equal(g.rules.ranks.Q.effect,effect==='none'?null:effect);
    assert.ok(S.play(g,0,[g.players[0].hand[0].id]).ok,effect);
    const turns = {skip:2,reverse:2,again:0,burn:0,pickup:2};
    assert.equal(g.turn,turns[effect] ?? 1,effect);
    assert.equal(g.pile.length,['pickup','burn'].includes(effect)?0:2,effect);
    if (effect==='pickup') assert.equal(g.players[1].hand.length,3);
    if (effect==='burn') assert.equal(g.burned.length,2);
    const legal = (...specs) => cards(specs).map(c=>S.canPlayCard(g.rules,c,g.pile));
    const expected = {
      stinger:[false,false,true,false], lower:[true,true,true,false],
      redNext:[false,true,false,true], blackNext:[true,false,true,false],
      transparent:[false,true,true,true], none:[false,false,true,true]
    };
    if (expected[effect]) assert.deepEqual(legal('3S','6D','QC','AH'),expected[effect],effect);
    if (effect==='reset') assert.deepEqual(legal('3S','AH'),[true,true]);
  }
});

test('every builder action on every editable rank finishes a seeded game with 2 to 5 players', () => {
  for (const rank of M.PICKABLE) for (const effect of [...S.EFFECTS,'none']) {
    const opts = roundTrip({sevensLower: rank !== '7', skipOn: rank !== '8', blindFollow:true, custom:[{rank,effect}]});
    for (let players=2; players<=5; players++) {
      const label = [rank,effect,players].join(' ');
      const g = S.newGame({rules:S.makeRuleset(opts),players,seed:2026});
      g.players.forEach(p=>S.cpuSwap(g,p.id));
      S.startPlay(g);
      for (let moves=0; g.phase==='play' && moves<g.rules.maxTurns; moves++) {
        const result = S.cpuTurn(g,g.turn);
        assert.ok(result.ok,label+' '+result.err);
      }
      assert.equal(g.phase,'over',label);
      assert.equal(g.stalemate,false,label);
      assert.equal(new Set(g.finished).size,players,label);
      const deck = [...g.draw,...g.pile,...g.burned,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];
      assert.equal(deck.length,52,label);
      assert.equal(new Set(deck.map(c=>c.id)).size,52,label);
    }
  }
});

test('invisible cards preserve every underlying restriction, including custom colour and stinger rules', () => {
  const opts = roundTrip({skipOn:true,transparentOn:true,transparentRank:'4',custom:[
    {rank:'K',effect:'stinger'}, {rank:'J',effect:'transparent'},
    {rank:'5',effect:'redNext'}, {rank:'9',effect:'blackNext'}
  ]});
  const rules = S.makeRuleset(opts);
  for (const rank of S.RANK_LIST) {
    const base = cards([rank+'S']);
    const covered = base.concat(cards(['4H','JC']));
    for (const invisible of cards(['4D','JD'])) assert.ok(S.canPlayCard(rules,invisible,base));
    for (const next of S.RANK_LIST) for (const suit of S.SUITS) {
      const card = {rank:next,suit};
      assert.equal(S.canPlayCard(rules,card,covered),S.canPlayCard(rules,card,base));
    }
  }
});
