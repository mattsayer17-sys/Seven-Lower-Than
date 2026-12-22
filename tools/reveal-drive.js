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
    for(const [seat,width,fail] of [[0,390,true],[0,390],[0,844],[1,390],[1,844]]){
      await page.setViewport({width,height:width===390?844:390,hasTouch:true});
      await page.goto('http://localhost/');
      await page.waitForSelector('#firstRandom, #hPlay',{visible:true});
      await page.evaluate(()=>document.querySelector('#firstRandom')?.click());
      await page.waitForSelector('#hPlay',{visible:true});
      await page.waitForSelector('#boot',{hidden:true});
      await page.click('#hPlay');
      await page.waitForSelector('#rNew',{visible:true});
      await page.click('#rNew');
      // Compact landscape deals use the X alone.
      const close = width === 844 ? '#trX' : '#trOk';
      await page.waitForSelector(close,{visible:true});
      await page.click(close);
      await page.evaluate(({seat,fail})=>{
        const m=window.__ms,g=m.game(),p=g.players[seat];
        // Force a real ten, keeping its actual DOM node and all 52 identities.
        const pools=[g.draw,...g.players.flatMap(q=>[q.hand,q.up,q.down])];
        const pool=pools.find(a=>a.some(c=>c.rank==='10'));
        const i=pool.findIndex(c=>c.rank==='10');
        [p.down[0],pool[i]]=[pool[i],p.down[0]];
        g.burned.push(...p.hand.splice(0),...p.up.splice(0),...p.down.splice(1),...g.draw.splice(0));
        g.phase='play';g.turn=seat;g.openingRank=null;
        if(fail){
          const zone=[g.burned,...pools].find(a=>a.some(c=>c.rank==='7'));
          g.pile.push(zone.splice(zone.findIndex(c=>c.rank==='7'),1)[0]);
        }
        const id=p.down[0].id;
        const card=document.querySelector('.card[data-id="'+id+'"]');
        m.render();
        const original=window.Shed.playBlind;
        window.resolutions=0;
        window.Shed.playBlind=(...args)=>{window.resolutions++;
          const result=original(...args);
          window.flipOutcome={success:result.event.success,hand:p.hand.length};
          return result;};
        window.samples=[];
        function frame(){
          const big=m.ui().big;
          if(big){
            const r=card.getBoundingClientRect();
            const visible=sel=>{
              const e=card.querySelector(sel);
              return !!e && e.getClientRects().length>0 && getComputedStyle(e).visibility==='visible' &&
                Number(getComputedStyle(e).opacity)>0;
            };
            const a=card.querySelector('.inner').getAnimations().find(a=>a.animationName==='lastTurn');
            const progress=a?.effect.getComputedTiming().progress ?? 0;
            const faces=['.front','.idx b','.idx svg','.rsym'].map(visible);
            window.samples.push([big.stage,card.isConnected,Number(getComputedStyle(card).opacity),
              r.x+r.width/2,r.y+r.height/2,r.width,getComputedStyle(card,'::before').width,progress,visible('.back'),faces,card.querySelector('.inner').getBoundingClientRect().width]);
          }
          if(!window.resolutions) requestAnimationFrame(frame);
        }
        m.advance();
        requestAnimationFrame(frame);
        if(!seat){card.click();card.click();}
      },{seat,fail});
      await page.waitForFunction(()=>window.resolutions>0,{timeout:18000});
      const data=await page.evaluate(()=>({outcome:window.flipOutcome,count:window.resolutions,phase:window.__ms.game().phase,samples:window.samples}));
      fs.writeFileSync(out+'/frames-'+width+'-'+seat+(fail?'-failed':'')+'.json',JSON.stringify(data));
      assert.equal(data.count,1);
      if(fail) assert.deepEqual(data.outcome,{success:false,hand:2});
      else assert.equal(data.phase,'over');
      assert.deepEqual([...new Set(data.samples.map(x=>x[0]))],['rise','tease','turn','verdict','land']);
      const turn=data.samples.filter(x=>x[0]==='turn'||x[0]==='verdict');
      assert.ok(turn.every(([,live,alpha,x,y,w,edge])=>live&&alpha===1&&w>0&&edge==='2px'&&
        Math.abs(x-turn[0][3])<1&&Math.abs(y-turn[0][4])<1&&Math.abs(w-turn[0][5])<1));
      for(const [stage,,,,,,,progress,back,faces,inner] of data.samples){
        const show=progress>=.5;
        assert.equal(back,!show,stage+' back '+progress);
        assert.ok(faces.every((v,i)=>v===(i===3 ? ['verdict','land'].includes(stage) : show)),stage+' face '+progress+' '+JSON.stringify(faces));
        assert.ok(inner>0,'never collapses');
        if(stage==='verdict'||stage==='land') assert.ok(show);
      }
      assert.ok(turn.some(x=>x[7]>0&&x[7]<.5)&&turn.some(x=>x[7]>.5));
      console.log('PASS',fail?'10 on 7 rejected':'10 burns',width,seat?'CPU':'human double tap',turn.length,'stable turn/verdict frames, one resolution');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
