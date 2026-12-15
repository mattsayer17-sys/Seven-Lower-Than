// Run the real local and CPU final-card paths without relying on a lucky deal.
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const out = process.env.SHOTS || '../evidence';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const page=await browser.newPage(), errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request',r=>r.respond(r.isNavigationRequest()?{contentType:'text/html',body:fs.readFileSync('dist-ios/index.html')}:{status:404}));
    await page.evaluateOnNewDocument(()=>{
      window.__MS_NO_STATS=true;
      if(location.origin==='http://localhost') localStorage.clear();
    });
    for(const seat of [0,1]) for(const width of [390,844]){
      await page.setViewport({width,height:width===390?844:390,hasTouch:true});
      await page.goto('http://localhost/');
      await page.waitForSelector('#hPlay',{visible:true});
      await page.waitForSelector('#boot',{hidden:true});
      await page.click('#hPlay');
      await page.waitForSelector('#rNew',{visible:true});
      await page.click('#rNew');
      await page.waitForSelector('#trOk',{visible:true});
      await page.click('#trOk');
      await page.evaluate(seat=>{
        const m=window.__ms,g=m.game(),p=g.players[seat];
        g.burned.push(...p.hand.splice(0),...p.up.splice(0),...p.down.splice(1),...g.draw.splice(0));
        g.phase='play';g.turn=seat;g.openingRank=null;
        const id=p.down[0].id;
        const card=document.querySelector('.card[data-id="'+id+'"]');
        const original=window.Shed.playBlind;
        window.resolutions=0;
        window.Shed.playBlind=(...args)=>{window.resolutions++;return original(...args);};
        window.samples=[];
        function frame(){
          const big=m.ui().big;
          if(big){
            const r=card.getBoundingClientRect();
            window.samples.push([big.stage,card.isConnected,Number(getComputedStyle(card).opacity),
              r.x+r.width/2,r.y+r.height/2,r.width,getComputedStyle(card,'::before').width]);
          }
          if(!window.resolutions) requestAnimationFrame(frame);
        }
        m.advance();
        requestAnimationFrame(frame);
        if(!seat){card.click();card.click();}
      },seat);
      await page.waitForFunction(()=>window.resolutions>0,{timeout:18000});
      const data=await page.evaluate(()=>({count:window.resolutions,phase:window.__ms.game().phase,samples:window.samples}));
      fs.writeFileSync(out+'/frames-'+width+'-'+seat+'.json',JSON.stringify(data));
      assert.equal(data.count,1);
      assert.equal(data.phase,'over');
      assert.deepEqual([...new Set(data.samples.map(x=>x[0]))],['rise','tease','turn','verdict']);
      const turn=data.samples.filter(x=>x[0]==='turn'||x[0]==='verdict');
      assert.ok(turn.every(([,live,alpha,x,y,w,edge])=>live&&alpha===1&&w>0&&edge==='2px'&&
        Math.abs(x-turn[0][3])<1&&Math.abs(y-turn[0][4])<1&&Math.abs(w-turn[0][5])<1));
      console.log('PASS',width,seat?'CPU':'human double tap',turn.length,'stable turn/verdict frames, one resolution');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
