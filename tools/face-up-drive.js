'use strict';
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve('dist-ios/index.html')).href;
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    for(const drag of [false,true]) {
      const page=await browser.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.setViewport({width:390,height:844,hasTouch:true});
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      await page.evaluateOnNewDocument(()=>{window.__MS_NO_STATS=true;localStorage.clear();});
      await page.goto(url);
      for(const sel of ['#hPlay','#rNew','#trOk']) {
        await page.waitForSelector(sel,{visible:true});await page.tap(sel);
      }
      await page.waitForFunction(()=>!window.__ms.ui().intro&&!window.__ms.ui().busy);
      const ids=await page.evaluate(()=>{
        const m=window.__ms,g=m.game(),p=g.players[0];
        const top=p.hand[0];top.rank='A';
        g.phase='play';g.turn=0;g.openingRank=null;g.draw=[];g.pile=[top];
        p.hand=[];p.up[0].rank='5';p.up[1].rank='6';p.up[2].rank='9';
        m.render();
        return [p.up[1].id,top.id];
      });
      await new Promise(resolve=>setTimeout(resolve,500));
      const card='#cards .card[data-id="'+ids[0]+'"]';
      if(drag){
        const from=await (await page.$(card)).boundingBox(),to=await (await page.$('#ring')).boundingBox();
        await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
        await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:12});await page.mouse.up();
      }else await page.tap(card);
      const result=await page.evaluate(()=>{
        const g=window.__ms.game(),p=g.players[0];
        return [p.hand.map(c=>c.id).sort(),p.up.length,p.down.length,g.pile.length,g.lastEvent?.faceId];
      });
      assert.deepEqual(errors,[]);
      assert.deepEqual(result,[[...ids].sort(),2,3,0,ids[0]]);
      console.log('PASS blocked face-up',drag?'drag':'tap','takes the selected card with the pile');
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
