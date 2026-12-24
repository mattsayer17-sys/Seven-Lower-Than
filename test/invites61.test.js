const test = require('node:test');
const assert = require('node:assert/strict');
const {handle} = require('../server/handler.js');
const {FakeDb} = require('../server/fakedb.js');

test('push only for newly issued invitations; retries, cancellation and crossed requests do not ping', async () => {
  const db = new FakeDb(), sent = [];
  const [me,peer] = [1,2].map(n=>'00000000-0000-4000-b000-00000000000'+n);
  const token = 'a'.repeat(64);
  db.t.shed_push = [{token,user_id:peer}];
  let issued = true;
  db.rpc = async (op,p) => {
    if (op==='shed_hit') return {data:true};
    assert.equal(op,'shed_social');
    assert.equal(p.p_uid,me);
    assert.equal(p.p_peer,peer);
    return {data:{issued,hostName:'Ace',items:[{id:peer,sentCode:'ABCDE',sent:true}]}};
  };
  const request = action=>handle(db,me,{op:'friends',action,peer,code:'ABCDE'},null,{
    notify:(tokens,msg)=>sent.push({tokens,msg})
  });
  assert.equal((await request('invite')).status,200);
  assert.deepEqual(sent[0].tokens,[token]);
  assert.equal(sent[0].msg.invite,true);
  assert.equal(sent[0].msg.code,'ABCDE');
  assert.match(sent[0].msg.body,/Ace/);
  issued=false;
  await request('invite');
  assert.equal((await request('cancel_invite')).status,200);
  assert.equal(sent.length,1);
  assert.equal((await request('open')).status,409);
});

test('notification opens the live inbox for an invite and the table for a game', async () => {
  const events = {},opened=[];
  global.window={Capacitor:{isNativePlatform:()=>true,Plugins:{PushNotifications:{
    requestPermissions:async()=>({receive:'granted'}),
    addListener:(name,cb)=>{ events[name]=cb; return {remove:()=>delete events[name]}; },
    register:()=>events.registration({value:'token'})
  }}}};
  try {
    const native=await import('../src/ui/native.js');
    assert.equal(await native.askForPush(async()=>({status:503})),false);
    assert.equal(await native.askForPush(async()=>({status:200})),true);
    native.onPushOpen(code=>opened.push(code));
    for (const invite of [true,false]) events.pushNotificationActionPerformed({notification:{data:{invite,code:'ABCDE'}}});
    assert.deepEqual(opened,['','ABCDE']);
  } finally { delete global.window; }
});
