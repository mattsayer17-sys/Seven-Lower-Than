// Portrait CSS geometry simulation. Use real devices for WebKit and native behaviour.
'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const url = process.env.AUDIT_URL || 'http://localhost:3000/';
const out = process.env.SHOTS;
if (out) fs.mkdirSync(out,{recursive:true});
async function check(browser,[width,height,top,bottom,deviceScaleFactor]) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>!r.url().startsWith('http') || new URL(r.url()).origin===new URL(url).origin ? r.continue() : r.abort());
  await page.setViewport({width,height,deviceScaleFactor,isMobile:true,hasTouch:true});
  const client = await page.createCDPSession();
  await client.send('Emulation.setSafeAreaInsetsOverride',{insets:{top,bottom,topMax:top,bottomMax:bottom}});
  // Use the real lobby. Fast mode deals an extra match before the welcome
  // screen, consuming the once-per-profile rules card before the first tap.
  await page.evaluateOnNewDocument(()=>{ window.__MS_NO_STATS=true; });
  await page.goto(url);
  await page.addStyleTag({content:'.card,.inner{transition:none!important}'});
  const visible = s=>page.waitForSelector(s,{visible:true,timeout:18000});
  const tap = async s=>{await visible(s);await page.tap(s);};
  const shot = async name=>{
    if(out) await page.screenshot({path:out+'/'+width+'x'+height+'-'+name+'.png'});
  };
  const fit = async selector=>{
    await visible(selector);
    const bad = await page.$$eval(selector,(nodes,t,b)=>nodes.filter(n=>{
      const r=n.getBoundingClientRect();
      return r.left<-.5||r.right>innerWidth+.5||r.top<t-.5||r.bottom>innerHeight-b+.5;
    }).map(n=>[n.id||n.dataset.id,n.getBoundingClientRect().toJSON()]),top,bottom);
    assert.deepEqual(bad,[],width+' '+selector+' '+JSON.stringify(bad));
  };
  await page.waitForSelector('#boot',{hidden:true});
  await visible('#firstName');
  await fit('#firstNameForm input, #firstNameForm button');
  await shot('nickname');
  await tap('#firstRandom');
  await visible('#hQuick');
  assert.deepEqual(await page.evaluate(()=>[innerWidth,innerHeight,...['paddingTop','paddingBottom'].map(k=>parseFloat(getComputedStyle(document.querySelector('#app'))[k]))]),[width,height,top,bottom]);
  await fit('.club button');
  await shot('home');
  if(process.env.IPAD) {
    await tap('#hProfile');
    await fit('#pClose,#saveGo2,#gamesOpen,#svExisting');
    await tap('#saveGo2');
    await fit('#svApple,#svGoogle,#svMail,#svPassword,#svBack');
    await shot('signin');
    await tap('#svBack');
    await tap('#pClose');
  }
  await tap('#hDaily');
  await fit('#dDeal,#dBack,#dX');
  await shot('daily');
  await tap('#dBack');
  await tap('#hHow'); await tap('#pmWatch');
  await page.waitForFunction(()=>document.querySelector('#capNext')?.offsetWidth && !document.querySelector('#capNext').disabled,{timeout:25000});
  await tap('#capNext');
  await page.waitForFunction(()=>document.querySelector('#capT')?.innerText.includes('Your nine cards'),{timeout:25000});
  await fit('#capNext,#capSkip,#cap');
  await shot('learn');
  await tap('#capSkip');
  await tap('#hPlay');
  await fit('#rClose,#rNew');
  await shot('setup');
  await tap('[data-format=house]');
  const blocked = await page.evaluate(()=>{
    const panel=document.querySelector('#pGame');
    const hidden=[];
    for (const id of ['pickRules','dPlay','tourBtn','voteBtn','rClose','rNew']) {
      const button=document.getElementById(id);
      button.scrollIntoView({block:'nearest'});
      const rect=button.getBoundingClientRect();
      if(!button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))) hidden.push(id);
    }
    panel.scrollTop=0;
    return hidden;
  });
  assert.deepEqual(blocked,[],width+' inaccessible setup buttons '+blocked);
  await tap('[data-format=classic]');
  await tap('#rNew');
  await visible('#trOk');
  await tap('#trOk');
  await new Promise(r=>setTimeout(r,500));
  await fit('#bReady,header button');
  const ids=await page.evaluate(()=>{const p=window.__ms.game().players[0];return p.hand.concat(p.up).map(c=>c.id);});
  await fit(ids.map(id=>'#cards [data-id="'+id+'"]').join(','));
  await shot('swap');
  await tap('#bReady');
  await page.waitForFunction(()=>window.__ms.game().phase==='play');
  await shot('play');
  if(process.env.IPAD && width>=700) {
    const before=await page.evaluate(()=>window.__ms.game().players[0].down.map(c=>c.id));
    await page.setViewport({width:height,height:width,deviceScaleFactor,isMobile:true,hasTouch:true});
    await page.waitForFunction(w=>window.__ms.layout().W===w,{},height);
    assert.deepEqual(await page.evaluate(()=>window.__ms.game().players[0].down.map(c=>c.id)),before);
    await fit('header button');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',width,height,top,bottom);
  await context.close();
}
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-gpu']});
  try {
    for(const size of process.env.IPAD ? [[1032,1376,24,20,1],[1376,1032,24,20,1],[744,1133,24,20,1],[1133,744,24,20,1],[507,1024,24,20,1],[375,812,24,20,1]] : [[393,852,59,34,3],[375,667,20,0,2],[390,844,47,34,3],[402,874,62,34,3],[430,932,59,34,3],[440,956,62,34,3],[393,645,0,0,3]]) await check(browser,size);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
