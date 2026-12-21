// Exercise live invitations on phone-sized screens without contacting real accounts.
'use strict';
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const {pathToFileURL} = require('node:url');
const {handle} = require('../server/handler');
const {FakeDb,lobbyOf} = require('../server/fakedb');
const url = pathToFileURL(process.argv[2] || 'dist-ios/index.html').href;
const [host,guest] = [1,2].map(n=>'00000000-0000-4000-b000-00000000000'+n);
async function scenario(browser,online,stranger,action) {
  const ctx = await browser.createBrowserContext();
  const db = new FakeDb(), errors = [], actions = [];
  const call = (uid,op,params)=>handle(db,uid,{op,v:3,...params});
  await call(host,'profile',{name:'Alex'});
  await call(guest,'profile',{name:'Sam'});
  const format = stranger ? 'house' : 'extreme';
  const {body:{code}} = await call(host,'create',{rules:{format},max:5});
  assert.ok(code);
  let dismissed=false;
  db.rpc=async (name,p)=>{
    if(name==='shed_hit') return {data:true};
    assert.equal(name,'shed_social');
    actions.push(p.p_action);
    if(p.p_action==='decline') dismissed=true;
    return {data:{looking:stranger,items:dismissed?[]:[{id:host,name:'Alex Longnickname',state:'At a table',
      invite:code,seconds:60,stranger,format:stranger?format:undefined}]}};
  };
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const size=(width,height)=>page.setViewport({width,height,hasTouch:true,isMobile:true});
  await size(320,568);
  await page.exposeFunction('rpc',b=>handle(db,guest,b));
  await page.exposeFunction('lobby',c=>lobbyOf(db,c));
  await page.evaluateOnNewDocument(uid=>{
    window.__MS_TRANSPORT={uid,testFriends:true,call:window.rpc,lobby:window.lobby};
  },guest);
  await page.goto(url+'?play=home');
  await page.waitForSelector('#boot',{hidden:true});
  if(online) await page.tap('#hOnline');
  const tap=a=>page.tap('[data-social="'+a+'"]');
  await page.waitForFunction((online,label)=>!!document.querySelector('#friendSummary')===online &&
    document.querySelector('.inviteDetails strong')?.textContent===label,{},online,stranger?'House Rules':'Extreme');
  const clock=()=>page.$eval('.gameInvite [role=timer]',e=>parseInt(e.textContent,10));
  const start=await clock();
  await page.waitForFunction(n=>parseInt(document.querySelector('.gameInvite [role=timer]').textContent,10)<n,{},start);
  for(const [w,h] of [[375,667],[320,568]]){
    await size(w,h);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const ok=await page.$$eval('.inviteChoices button',buttons=>buttons.length===2 && buttons.every(b=>{
      const r=b.getBoundingClientRect();
      return r.height>=44 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.top>=0 &&
        document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b && b.scrollWidth<=b.clientWidth;
    }));
    assert.ok(ok,[online,stranger,action,w].join(' '));
    if(process.env.SHOTS && action==='decline') await page.screenshot({path:require('path').join(process.env.SHOTS,
      [online?'online':'home',stranger?'stranger':'friend',w].join('-')+'.png')});
  }
  if(stranger){
    await tap('block');
    await page.waitForSelector('[data-social=cancelBlock]');
    assert.equal(db.t.shed_blocks.length,0);
    await tap('cancelBlock');
  }
  await tap(action);
  if(action==='open') await page.waitForSelector('#olSeats .row');
  else await page.waitForSelector('.gameInvite',{hidden:true});
  assert.equal(actions.filter(a=>a===action).length,1);
  assert.equal(lobbyOf(db,code).seats.length,action==='open'?2:1);
  assert.deepEqual(errors,[]);
  console.log('PASS',online?'online':'home',stranger?'stranger':'friend',action);
  await ctx.close();
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try{
    for(const online of [false,true]) for(const stranger of [true,false])
      for(const action of ['decline','open']) await scenario(browser,online,stranger,action);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
