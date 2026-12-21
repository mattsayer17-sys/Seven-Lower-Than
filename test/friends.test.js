'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {handle} = require('../server/handler.js');
const peer = '00000000-0000-4000-b000-000000000001';
const db = result => ({rpc:async (name,args) => {
  if (name === 'shed_hit') return {data:true};
  assert.equal(name,'shed_social');
  assert.equal(args.p_uid,'owner');
  assert.equal(args.p_peer,peer);
  return result;
}});
const call = (action,result,extra) => handle(db(result),'owner',{op:'friends',action,peer,code:'ABCDE',uid:peer,...extra});
test('friends use the authenticated caller and reject invalid actions and peers',async () => {
  assert.equal((await call('hide',{data:{items:[]}})).status,200);
  assert.equal((await call('accept',null,{peer:'oops'})).status,400);
  assert.equal((await call('delete',null)).status,400);
  assert.equal((await call('request',{error:'private'})).status,503);
});
test('opening an invitation requires a current invitation from this host to this table',async () => {
  for(const [id,invite,status] of [[peer,'ABCDE',200],[peer,'ZZZZZ',409],['other','ABCDE',409],[peer,null,409]]) {
    assert.equal((await call('open',{data:{items:[{id,invite}]}})).status,status);
  }
});
