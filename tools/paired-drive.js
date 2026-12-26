'use strict';
// Two separate phone profiles run the release UI against the real handler in memory.
const puppeteer=require('puppeteer-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const {handle}=require('../server/handler.js');
const {FakeDb,lobbyOf,chatOf}=require('../server/fakedb.js');
const db=new FakeDb();
const url=require('node:url').pathToFileURL(path.resolve('dist-ios/index.html')).href;
const errors=[];
async function phone(browser,uid,width,link=''){
  const page=await (await browser.createBrowserContext()).newPage();
  await page.setViewport({width,height:844,isMobile:true,hasTouch:true});
  page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('call',arg=>handle(db,uid,arg));
  await page.exposeFunction('lobby',code=>lobbyOf(db,code));
  await page.exposeFunction('view',code=>db.t.shed_views.find(v=>v.code===code&&v.user_id===uid));
  await page.exposeFunction('chat',(code,after)=>chatOf(db,code,after).map(m=>({...m,created_at:new Date(Date.now()-60000).toISOString()})));
  await page.evaluateOnNewDocument(uid=>{
    window.__MS_FAST=false;
    window.__MS_TRANSPORT={uid,call:window.call,lobby:window.lobby,view:window.view,
      mine:async()=>[],chat:window.chat,chatHead:async code=>(await window.chat(code,0)).at(-1)?.id||0};
  },uid);
  await page.goto(url+link);
  return page;
}
async function tap(p,s){
  await p.bringToFront();
  await p.waitForSelector(s,{visible:true,timeout:10000});
  await p.tap(s);
}
async function send(from,to,icon){
  await tap(from,'#chatBtn');
  await tap(from,'#chatPanel [data-e="'+icon+'"]');
  await from.waitForFunction(()=>document.querySelector('#chatPanel').classList.contains('hidden'),{timeout:4000});
  await to.bringToFront();
  await to.waitForFunction(icon=>{
    const b=document.querySelector('#fx .bubble:not(.me)');
    if(!b||b.textContent!==icon||Number(getComputedStyle(b).opacity)<.8)return false;
    const r=b.getBoundingClientRect(),t=document.querySelector('#fx').getBoundingClientRect();
    return r.top>t.top+t.height*.5 && r.top>=t.top&&r.bottom<=t.bottom&&r.left>=t.left&&r.right<=t.right;
  },{timeout:9000},icon).catch(async error=>{
    console.error('Test chat',icon,db.t.shed_chat.map(c=>c.body),await to.evaluate(()=>({
      cursor:__ms.remote().chatAfter,bubble:document.querySelector('.bubble.incoming')?.innerText,
      status:document.querySelector('#reactionStatus').textContent
    })));
    throw error;
  });
  if(process.env.SHOTS)await to.screenshot({path:path.join(process.env.SHOTS,'reaction-'+to.viewport().width+'.png')});
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,args:['--disable-gpu']});
  try{
    const a=await phone(browser,'one',390);
    await a.waitForFunction(()=>!document.querySelector('#boot'));
    await a.waitForSelector('#skipNickname, #hOnline',{visible:true});
    if(await a.$('#skipNickname')) await tap(a,'#skipNickname');
    await tap(a,'#hOnline');
    await tap(a,'#olRuleSeg [data-r=extreme]');
    await tap(a,'#olMake');
    await a.waitForFunction(()=>document.querySelector('#olBrief')?.textContent.includes('Jokers'));
    const code=db.t.shed_tables[0].code;
    const b=await phone(browser,'two',375,'?join='+code);
    await b.waitForFunction(()=>!document.querySelector('#boot')&&document.querySelector('#olInvRules')?.textContent.includes('Jokers'));
    await tap(b,'#olSit');
    await b.waitForSelector('#olBrief',{visible:true});
    await b.waitForFunction(()=>document.querySelector('#olBrief').textContent.includes('Extreme'));
    if(process.env.SHOTS)await b.screenshot({path:path.join(process.env.SHOTS,'extreme-guest.png')});
    await tap(a,'#olStart:enabled');
    for(const p of [a,b]){await p.bringToFront();await p.waitForFunction(()=>__ms.remote()?.chatAfter!=null && __ms.game().rules.ranks.Joker && !__ms.ui().intro && !__ms.ui().hideui);}
    console.log('PASS Extreme host, invitation and guest lobby, both games have Jokers');
    for(const p of [a,b]){
      await p.bringToFront();
      await p.waitForSelector('#trOk',{visible:true});
      assert.deepEqual(await p.$$eval('#trules li b',els=>els.map(el=>el.textContent)),['2','3','4','7','8','10','Joker','4×']);
      if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,'extreme-deal.png')});
      await tap(p,'#trOk');
    }
    await send(a,b,'\u{1F602}');
    await send(b,a,'🔥');
    await new Promise(resolve=>setTimeout(resolve,1300));
    await send(a,b,'👏');
    await send(b,a,'👏');
    assert.equal(db.t.shed_chat.length,4);
    // A tied local set and a much longer server rivalry must remain distinct.
    for(const [p,winner] of [[a,0],[b,1]]){
      await p.bringToFront();
      await p.evaluate(winner=>{
        const g=__ms.game(),id=g.seats[1];
        const previous={code:'earlier',w:winner,l:1-winner};
        __ms.prof().h2h['h:'+id]={w:0,l:0,duel:previous};
        const call=__MS_TRANSPORT.call;
        __MS_TRANSPORT.call=arg=>arg.op==='h2h'?Promise.resolve({status:200,body:{h2h:{[id]:{w:12,l:9}}}}):call(arg);
        g.phase='over';g.finished=[winner,1-winner];g.loser=1-winner;g.players[winner].out=true;
        g.players[1].name='Matty Boom-Boom';
        __ms.advance();
      },winner);
      await p.waitForFunction(()=>document.querySelector('.careerRecord')?.innerText.includes('12'));
      assert.match(await p.$eval('#instantRematch',b=>b.textContent),/Decider/);
      await p.waitForFunction(()=>document.querySelector('.finishScore')?.innerText.includes('Decider next'));
      await new Promise(resolve=>setTimeout(resolve,1800));
      assert.ok(await p.evaluate(()=>{
        const b=document.querySelector('#instantRematch').getBoundingClientRect();
        return document.querySelector('.finishScore').getBoundingClientRect().bottom <
          document.querySelector('.sheet').getBoundingClientRect().top &&
          document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.id==='instantRematch';
      }));
      if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,'decider-'+winner+'.png')});
    }
    console.log('PASS separate confirmed history and decider, both seats');
    assert.deepEqual(errors,[]);
    console.log('PASS visible reactions both directions with 60s clock difference');
  } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
