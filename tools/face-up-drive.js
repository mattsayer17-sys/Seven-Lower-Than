'use strict';
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve('dist-ios/index.html')).href;
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    for(const mode of ["tap","drag","pair"]) {
      const drag=mode==="drag",pair=mode==="pair";
      const page=await browser.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.setViewport({width:393,height:852,hasTouch:true});
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      await page.evaluateOnNewDocument(()=>{window.__MS_FAST=true;window.__MS_NO_STATS=true;localStorage.clear();});
      await page.goto(url);
      await page.waitForFunction(()=>window.__ms?.game());
      await page.evaluate(()=>{
        document.querySelector('#coach')?.remove();
        if(window.__ms.game().phase==='swap') document.querySelector('#bReady').click();
      });
      await page.waitForFunction(()=>window.__ms.game().phase==='play' && !window.__ms.ui().busy && window.__ms.game().turn===0);
      if(pair){
        await page.evaluate(()=>window.__ms.toast());
        await page.waitForSelector('#toast.on');
        const box=await (await page.$('#toast')).boundingBox();
        assert.ok(box.y>=9 && box.x>=0 && box.x+box.width<=393);
      }
      const ids=await page.evaluate(pair=>{
        const m=window.__ms,g=m.game(),p=g.players[0];
        // Keep the next seat from playing before the pickup is inspected.
        g.players.forEach(player=>{player.human=true;});
        const top=p.hand[0];top.rank='A';
        g.phase='play';g.turn=0;g.openingRank=null;g.draw=[];g.pile=[top];
        p.hand=[];p.up[0].rank='5';p.up[1].rank='6';p.up[2].rank='9';
        if(pair) p.up[0].rank=p.up[1].rank="8";
        m.render();
        return [p.up[1].id,top.id,...(pair?[p.up[0].id]:[])];
      },pair);
      await new Promise(resolve=>setTimeout(resolve,500));
      const card='#cards .card[data-id="'+ids[0]+'"]';
      if(drag){
        const from=await (await page.$(card)).boundingBox(),to=await (await page.$('#ring')).boundingBox();
        await page.mouse.move(from.x+from.width/2,from.y+from.height/2);await page.mouse.down();
        await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:12});await page.mouse.up();
      }else await page.tap(card);
      if(pair){
        assert.equal(await page.$eval('#bPlay',b=>b.textContent),'Take 1 + pile');
        await page.tap('#cards .card[data-id="'+ids[2]+'"]');
        assert.equal(await page.$eval('#bPlay',b=>b.textContent),'Take 2 + pile');
        await page.tap('#bPlay');
      }
      const result=await page.evaluate(()=>{
        const g=window.__ms.game(),p=g.players[0];
        return [p.hand.map(c=>c.id).sort(),p.up.length,p.down.length,g.pile.length,g.lastEvent?.faceIds || g.lastEvent?.faceId];
      });
      assert.deepEqual(errors,[]);
      assert.deepEqual(result,[[...ids].sort(),pair?1:2,3,0,pair?[ids[0],ids[2]]:ids[0]]);
      console.log('PASS blocked face-up',mode,'takes the selection with the pile');
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
