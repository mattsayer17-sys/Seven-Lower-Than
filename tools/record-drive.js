'use strict';
// Two isolated devices, the real save handler and an in-memory database.
// No provider credentials, emails or public scores are used.
const assert=require('node:assert/strict');
const {handle}=require('../server/handler');
const {FakeDb}=require('../server/fakedb');
const puppeteer=require('puppeteer-core');
const path=require('node:path');
const url=require('node:url').pathToFileURL(path.resolve(process.argv[2]||'dist-ios/index.html')).href;
const db=new FakeDb();
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH, args:['--no-sandbox']});
 const errors=[];
 let offline=true;
 async function device(){
  const ctx=await browser.createBrowserContext(), page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:390,height:844,hasTouch:true});
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.exposeFunction('recordCall', async body=>offline?{status:503,body:{}}:handle(db,'user',body));
  await page.evaluateOnNewDocument(()=>{
   window.__MS_TRANSPORT={uid:'user',call:b=>window.recordCall(b),account:async()=>({email:'test@example.com'}),
    addEmail:async()=>({ok:true}),sendSignIn:async()=>({ok:true}),verifyCode:async(_,code,type)=>{window.codeType=type;return {ok:code==='123456'};}};
  });
  await page.goto(url);
  const tap=async s=>{await page.waitForSelector(s,{visible:true});await page.tap(s);};
  await tap('#firstRandom');
  const email=async()=>{
    await tap('#svMail');await page.type('#svEmail','test@example.com');await tap('#svSend');
    await page.waitForSelector('#svCode');await page.type('#svCode','123456');await tap('#svSend');
  };
  return {ctx,page,tap,email};
 }
 try{
  const a=await device();
  await a.tap('#hPlay');await a.tap('#rNew');await a.tap('#trOk');
  await a.page.waitForFunction(()=>!window.__ms.ui().intro);
  await a.page.evaluate(()=>{
    const m=window.__ms,g=m.game(),p=m.prof(),k=new Date().toISOString().slice(0,10);
    p.daily[k]={turns:44,res:'win',boardId:'profile-board',picked:1};
    p.h2h['h:person']={w:2,l:1,n:'Taylor'};
    g.finishStats={blind:true,close:false,sweep:true};g.phase='over';g.loser=1;g.finished=[0,1];g.winner=0;m.advance();
  });
  await a.page.waitForSelector('#saveNudge');
  if(process.env.SHOTS) await a.page.screenshot({path:process.env.SHOTS+'/save-offer.png'});
  await a.tap('#saveGo');assert.equal(await a.page.$eval('#modal h2',e=>e.textContent),'Sign in');await a.tap('#svSwitch');await a.email();
  await a.page.waitForSelector('#svRetry');
  assert.equal(db.t.shed_saves.length,0);
  assert.equal(await a.page.evaluate(()=>window.codeType),'email_change');
  offline=false;await a.tap('#svRetry');await a.page.waitForSelector('#svDone');
  const saved=JSON.parse(db.t.shed_saves[0].data['ms.profiles']).list[0];
  assert.equal(saved.finishes[0][1],1);assert.equal(saved.w,1);assert.equal(saved.h2h['cpu-easy'].w,1);
  console.log('PASS first result, failed cloud read never writes, retry saves CPU win and profile');
  await a.tap('#svDone');await a.page.reload();await a.page.waitForSelector('#hQuick');
  assert.equal(await a.page.$('#saveNudge'),null);
  await a.ctx.close();
  const b=await device();
  await b.tap('#hProfile');await b.tap('#saveGo2');await b.tap('#svSwitch');await b.email();
  await b.page.waitForSelector('#svUse');assert.equal(await b.page.evaluate(()=>window.codeType),'email');
  await b.tap('#svKeep');await b.tap('#svBack');await b.tap('#svUse');
  await b.page.waitForSelector('#hQuick');
  assert.deepEqual(await b.page.evaluate(()=>window.__ms.prof().h2h),saved.h2h);
  assert.deepEqual(await b.page.evaluate(()=>window.__ms.prof().daily),saved.daily);
  await b.page.evaluate(()=>{window.__fakeBoard={players:2,rank:2,top:[{rank:1,name:'Swift Fox',res:'win',turns:39},{rank:2,name:'Player',me:true,res:'win',turns:44}]};});
  await b.tap('#hProfile');await b.tap('#gamesOpen');await b.page.waitForSelector('.gameRow');
  assert.equal(await b.page.$$eval('.gameRow',rs=>rs.length),2);
  await b.tap('#gamesBack');await b.tap('#pClose');
  await b.tap('#hDaily');await b.page.waitForSelector('#dTop .me');
  assert.match(await b.page.$eval('#dRank',e=>e.textContent),/2 of 2/);
  if(process.env.SHOTS) await b.page.screenshot({path:process.env.SHOTS+'/small-board.png'});
  await b.tap('#dClose');await b.tap('#hProfile');
  assert.deepEqual(await b.page.$$eval('#dailyStats b',els=>els.map(e=>e.textContent)),['1','1','1 / 1']);
  assert.match(await b.page.$eval('#pH2h',el=>el.textContent),/Taylor3 games2 . 1/);
  assert.deepEqual(await b.page.$$eval('#finishStats b',els=>els.map(e=>e.textContent)),['1','0','1']);
  console.log('PASS winning moments restored on a second device');
  if(process.env.SHOTS) await b.page.screenshot({path:process.env.SHOTS+'/record.png'});
  assert.deepEqual(await b.page.$$eval('#runStats b',els=>els.map(e=>e.textContent)),['100%','1','1']);
  await b.tap('#pClose');
  await b.page.evaluate(()=>{
    const p=window.__ms.prof();
    for(let i=1;i<=40;i++) p.h2h['h:r'+i]={n:'Friend '+i,w:1,l:0};
    window.batches=[];
    const t=window.__MS_TRANSPORT, original=t.call;
    t.call=async body=>{
      if(body.op!=='h2h')return original(body);
      window.batches.push(body.with.length);
      if(window.batches.length===2)return {status:503};
      const h2h=Object.fromEntries(body.with.map(id=>[id,{w:8,l:3}]));
      if(body.with.includes('r1')) Object.assign(p.h2h['h:r1'],{at:1234,w:2});
      return {status:200,body:{h2h}};
    };
  });
  await b.tap('#hProfile');
  await b.page.waitForFunction(()=>window.__ms.prof().h2h['h:r40'].w===8);
  assert.deepEqual(await b.page.evaluate(()=>[window.batches,...['r1','r2','r20','r40'].map(id=>window.__ms.prof().h2h['h:'+id].w)]),[[20,20,1],2,8,1,8]);
  console.log('PASS 41 rivals, failed middle batch, newer local finish and restored win streak');
  assert.deepEqual(errors,[]);
  console.log('PASS second device, cancelled overwrite, restore CPU and friend scores, streak, daily identity, rank at two players');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
