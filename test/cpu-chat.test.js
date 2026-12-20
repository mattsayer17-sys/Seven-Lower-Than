'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { reaction } = require('../src/cpu-chat');
const { allowed } = require('../src/reactions');

test('CPU jokes about its own forced pickup and keeps jokes out of online chat', () => {
  const ev = {type:'play', pi:0, forced:{pi:2,count:8}};
  const reply = reaction(ev);
  assert.equal(reply.seat, 2);
  assert.ok(reply.lines.includes('🤡'));
  assert.ok(reply.lines.includes('I need a bag!'));
  assert.equal(allowed('I need a bag!'), false);
  assert.ok(!reaction({...ev, pi:2, forced:{pi:0,count:8}}).lines.includes('🤡'));
});

test('CPU reacts to special plays and stays quiet on ordinary turns', () => {
  assert.equal(reaction({type:'play',pi:0,cards:[{}]}), undefined);
  assert.ok(reaction({type:'blind',pi:1,success:false,picked:3}).lines.includes('🤡'));
  assert.ok(reaction({type:'blind',pi:0,success:true}).lines.includes('What a flip!'));
  assert.ok(reaction({type:'play',pi:1,burned:true}).lines.includes('Toast anyone?'));
  assert.ok(reaction({type:'pickup',pi:1,stung:true,count:9}).lines.includes('Who let the bees in?'));
});
