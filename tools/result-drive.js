// Two isolated local profiles. Exercise real result, persistence and reload code with synthetic final positions.
'use strict';
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2] || 'dist/index.html')).href;
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,args:['--no-sandbox','--disable-gpu']});
  try {
    for(const seat of [0,1]){
      const ctx=await browser.createBrowserContext(), page=await ctx.newPage();
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
      await page.evaluateOnNewDocument(()=>{
        window.__MS_FAST=true;
        window.__MS_NO_STATS=true;
        window.__MS_TRANSPORT={uid:null,call:async()=>({status:503})};
      });
      const finish=async(id,winner,draw=false)=>{
        await page.goto(url);
        await page.waitForFunction(()=>window.__ms?.game()?.phase==='swap');
        await page.evaluate(({seat,id,winner,draw})=>{
          const m=window.__ms,g=m.game(),first=winner===seat?0:1;
          Object.assign(g,{phase:'over',online:true,seats:seat?['b','a']:['a','b'],matchCode:id,
            finished:[first,1-first],winner:1-first,loser:first,stalemate:draw});
          g.meta.online=true;
          g.players[1].name=seat?'Matt':'Teeta';
          const p=g.players[first];
          g.burned.push(...p.hand.splice(0),...p.up.splice(0),...p.down.splice(0));
          p.out=true;
          m.advance();
        },{seat,id,winner,draw});
        await page.waitForSelector('#again',{visible:true});
        return page.evaluate(()=>{
          const p=window.__ms.prof(),g=window.__ms.game();
          return {record:[p.g,p.w,p.m],pair:p.h2h['h:'+g.seats[1]],text:document.querySelector('#modal').innerText,
            score:document.querySelector('.rival b')?.textContent,order:g.finished};
        });
      };
      const one=await finish('trialA',1);
      if (seat) {
        await page.waitForSelector('.finalAwards',{visible:true,timeout:2000});
        await new Promise(resolve=>setTimeout(resolve,5000));
        assert.ok(await page.$eval('.finalAwards',el=>el.offsetHeight>0 && el.querySelectorAll('b').length>1));
        assert.ok(await page.$('[data-e="Bugsy"]'));
      }
      assert.deepEqual(one.record,[1,seat,1-seat]);
      assert.equal(one.score,seat?'1 – 0':'0 – 1');
      assert.match(one.text,/Head-to-head wins/);
      assert.doesNotMatch(one.text,/🪨/);
      if(!seat) assert.match(one.text,/9 cards left/);
      assert.deepEqual(one.order,seat?[0,1]:[1,0]);
      if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/result-'+seat+'.png'});
      assert.deepEqual((await finish('trialA',1)).record,one.record);
      assert.equal((await finish('trialB',0)).score,'1 – 1');
      const three=await finish('trialC',1);
      assert.equal(three.score,seat?'2 – 1':'1 – 2');
      assert.deepEqual(three.record,[3,1+seat,2-seat]);
      const stopped=await finish('trialD',1,true);
      assert.match(stopped.text,/Game interrupted/);
      assert.equal(stopped.score,undefined);
      assert.deepEqual(stopped.record,three.record);
      assert.deepEqual(stopped.pair,three.pair);
      assert.deepEqual(errors,[]);
      console.log('PASS perspective',seat,'one result, repeated delivery after reload, alternating winners, interrupted legacy game');
      await ctx.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
