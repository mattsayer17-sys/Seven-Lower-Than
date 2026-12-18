'use strict';
const puppeteer=require('puppeteer-core');
const assert=require('node:assert/strict');
const path=require('node:path');
const url=require('node:url').pathToFileURL(path.resolve('dist-ios/index.html')).href;
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const p=await browser.newPage();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(6000);
    await p.setOfflineMode(true);
    await p.evaluateOnNewDocument(()=>{window.__MS_FAST=true;window.__MS_START=true;});
    const size=(width,height)=>p.setViewport({width,height,isMobile:true,hasTouch:true});
    await size(390,844);
    await p.goto(url);
    await p.evaluate(()=>{
      const profile=window.__ms.prof();
      profile.g=18;profile.flags.welcomed=true;profile.flags.tableRulesSeen=true;
      localStorage.setItem('ms.profiles',JSON.stringify({cur:profile.id,list:[profile]}));
    });
    const colours=new Set();
    for (const format of ['classic','extreme','house']) {
      const kind=format==='classic'?'standard':format;
      for (let deal=1;deal<=3;deal++){
        await p.reload();
        await p.waitForSelector('#rNew',{visible:true});
        await p.click('[data-format="'+format+'"]');
        await p.click('#rNew');
        await p.waitForSelector('#bReady',{visible:true});
        if(deal===3){
          assert.equal(await p.$('#trules'),null);
          colours.add(await p.$eval('#dealLabel.'+kind,e=>getComputedStyle(e).backgroundColor));
        } else {
          await p.waitForSelector('#trules .'+kind,{visible:true});
          for(const [w,h] of [[320,568],[390,844],[844,390],[1032,1376]]){
            await size(w,h);
            await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
            const metrics=await p.$eval('#trules',el=>[el.scrollHeight-el.clientHeight,el.scrollWidth-el.clientWidth,el.querySelector('#trX').offsetWidth]);
            assert.deepEqual(metrics,[0,0,44],format+' '+w+' '+metrics);
            if(process.env.SHOTS && w===390 && deal===1)await p.screenshot({path:path.join(process.env.SHOTS,kind+'.png')});
          }
          await size(390,844);
          await p.click(deal===1?'#trX':'#trOk');
          assert.equal(await p.$('#trules'),null);
        }
        await p.click('#bReady');
        await p.waitForFunction(()=>window.__ms.game().phase==='play');
        console.log('PASS',kind,deal);
      }
    }
    assert.equal(colours.size,3);
    await p.reload();
    await p.waitForSelector('#rNew',{visible:true});
    await p.click('[data-format=house]');
    await p.click('#pickRules');
    await p.click('#rFour');
    await p.click('#tabGame');
    await p.click('#rNew');
    await p.waitForSelector('#trules .house',{visible:true});
    assert.deepEqual(errors,[]);
    console.log('PASS changed house rules get a fresh summary');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
