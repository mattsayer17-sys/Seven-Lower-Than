// Touch tests with independent browser profiles and the real lobby handler. Social SQL is simulated.
'use strict';
const puppeteer=require('puppeteer-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const {handle}=require('../server/handler');
const {FakeDb,lobbyOf}=require('../server/fakedb');
const url=require('node:url').pathToFileURL(process.argv[2]||'dist/index.html').href;
const ids=[1,2].map(n=>'00000000-0000-4000-b000-00000000000'+n);
const db=new FakeDb(),errors=[],actions=[];
let sender=1, accepted=false, invite;
db.rpc=async(name,p)=>{
  if(name==='shed_hit') return {data:true};
  assert.equal(name,'shed_social');
  const i=ids.indexOf(p.p_uid),a=p.p_action;
  actions.push(a);
  if(a==='request') sender=i;
  if(a==='remove') sender=null;
  if(a==='accept') accepted=true;
  if(a==='invite') invite=p.p_code;
  const other={name:i?'Alex':'Sam',id:ids[1-i]};
  return {data:{items:sender===null?[]:[{...other,state:accepted?'Online':sender===i?'Requested':'Request',
    sent:!!invite&&!i,invite:i&&p.p_available?invite:null,seconds:60}],recent:a==='list'&&sender===null?[other]:[]}};
};
async function phone(browser,i,width,height){
  const page=await (await browser.createBrowserContext()).newPage();
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width,height,isMobile:true,hasTouch:true});
  await page.exposeFunction('rpc',b=>handle(db,ids[i],b));
  await page.exposeFunction('lobby',c=>lobbyOf(db,c));
  await page.evaluateOnNewDocument(uid=>{
    window.__MS_TRANSPORT={uid,testFriends:true,call:window.rpc,lobby:window.lobby,mine:async()=>[]};
  },ids[i]);
  await page.goto(url+'?play=home');
  await page.waitForSelector('#boot',{hidden:true});
  return page;
}
async function visible(p,s){
  await p.bringToFront();
  try {await p.waitForSelector(s,{visible:true});}
  catch(e){console.log(s,await p.$eval('#modal',m=>m.innerText),errors);throw e;}
}
async function tap(p,s){
  await visible(p,s);
  await p.$eval(s,b=>b.scrollIntoView({block:'center'}));
  await p.tap(s);
}
async function check(p,s,n,file){
  await visible(p,s);
  const buttons=await p.$$eval(s,bs=>bs.map(b=>{
    const r=b.getBoundingClientRect();
    return [r.height>=44,r.left>=0,r.right<=innerWidth,r.top>=0,r.bottom<=innerHeight,
      document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b,b.scrollWidth<=b.clientWidth];
  }));
  if(process.env.SHOTS) await p.screenshot({path:path.join(process.env.SHOTS,file+'.png')});
  assert.equal(buttons.length,n);
  assert.ok(buttons.flat().every(Boolean),file+JSON.stringify(buttons));
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,args:['--disable-gpu']});
  try{
    for(const [i,uid] of ids.entries()) await handle(db,uid,{op:'profile',name:i?'Sam':'Alex'});
    const a=await phone(browser,0,320,568);
    await check(a,'.friendRequest button',2,'request-320');
    await tap(a,'.friendRequest [data-social=remove]');
    await a.waitForSelector('.friendRequest',{hidden:true});
    await tap(a,'#hOnline');
    await tap(a,'#friendSummary');
    await tap(a,'[data-social=request]');
    await visible(a,'#friendList [data-social=cancel_request]');
    await tap(a,'#friendSummary');
    const b=await phone(browser,1,375,667);
    await check(b,'.friendRequest button',2,'request-375');
    await tap(b,'[data-social=accept]');
    await b.waitForSelector('.friendRequest',{hidden:true});
    assert.equal(accepted,true);
    await tap(a,'#olRuleSeg [data-r=classic]');
    await tap(a,'#olMake');
    await tap(a,'[data-social=invite]');
    await tap(b,'[data-social=open]');
    const fmt=f=>'#olFormats [data-format='+f+']';
    await visible(b,fmt('classic')+'.on');
    await check(b,'#olFormats button',3,'guest-375');
    await visible(a,'.seatFriend');
    await check(a,'#olFormats button',3,'host-320');
    assert.equal(await b.$$eval('.seatFriend',slots=>slots.length),1);
    for(const f of ['extreme','classic','house']){
      await tap(b,fmt(f));
      await visible(a,'#vYes');
      if(f==='extreme') await check(a,'#olVote .btn',2,'vote-320');
      await tap(a,'#vYes');
      for(const p of [a,b]) await visible(p,fmt(f)+'.on');
    }
    await tap(b,'#olPropBox summary');
    await b.select('#tblChange','custom');
    await visible(b,'#tblCustomBox select');
    for(const a of ['request','remove','accept','invite','open']) assert.equal(actions.filter(x=>x===a).length,1,a);
    // Simulate two unrelated players who joined using a shared link.
    sender=null;
    accepted=false;
    invite=null;
    const sync=async p=>{
      await p.bringToFront();
      await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    };
    await sync(b);
    await tap(b,'.seatFriend [data-social=request]');
    await visible(b,'.seatFriend [data-social=cancel_request]');
    await sync(a);
    await visible(a,'.seatFriend [data-social=accept]');
    await a.$eval('.seatFriend',e=>e.scrollIntoView({block:'center'}));
    await check(a,'.seatFriend button',2,'seat-request-320');
    await tap(a,'.seatFriend [data-social=accept]');
    await a.waitForFunction(()=>document.querySelector('.seatFriend').innerText.includes('Friends'));
    assert.equal(accepted,true);
    assert.deepEqual(errors,[]);
    console.log('PASS friend decline, recent request, accept, invitation, all three guest format switches, custom picker and lobby friendship');
  }finally{await browser.close();}
})();
