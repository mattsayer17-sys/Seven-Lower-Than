'use strict';
// Capture deterministic points of the actual animation without racing the screenshot encoder.
const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('path').resolve('dist-ios/index.html')).href;
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
 try {
  const p=await browser.newPage();
  const shot=name=>p.screenshot({path:process.env.SHOTS+'/'+name+'.png'});
  await p.evaluateOnNewDocument(()=>{window.__MS_NO_STATS=true;});
  await p.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
  await p.goto(url);
  await p.waitForSelector('#boot',{hidden:true});
  await p.evaluate(()=>window.__ms.setSettings({custom:[{rank:'3',effect:'stinger'}]}));
  await p.click('#hHow');
  await p.waitForSelector('.guide .rl-sym.stinger');
  for(const width of [320,390]){
    await p.setViewport({width,height:width===320?568:844,isMobile:true,hasTouch:true});
    await p.evaluate(()=>{
      document.querySelector('.guide .rl-sym.stinger').scrollIntoView({block:'center'});
    });
    const info=await p.evaluate(()=>[...document.querySelectorAll('.guide .rl-sym')].map(e=>[getComputedStyle(e).backgroundColor,e.closest('li').scrollWidth<=e.closest('li').clientWidth+1]));
    assert.ok(info.length>=5&&info.every(([c,fit])=>c==='rgb(17, 38, 73)'&&fit));
    await shot('guide-'+width);
  }
  console.log('PASS guide, dark badges and no clipped rows at 320 and 390');
  await p.click('#pmDone');
  await p.click('#hPlay');await p.click('#rNew');
  await p.waitForSelector('#trOk',{visible:true});await shot('house');await p.click('#trOk');
  await p.evaluate(()=>{
    const m=window.__ms,g=m.game(),q=g.players[0],pools=[g.draw,...g.players.flatMap(x=>[x.hand,x.up,x.down])];
    const pool=pools.find(a=>a.some(c=>c.rank==='10')),i=pool.findIndex(c=>c.rank==='10');
    [q.down[0],pool[i]]=[pool[i],q.down[0]];
    g.burned.push(...q.hand.splice(0),...q.up.splice(0),...q.down.splice(1),...g.draw.splice(0));
    g.phase='play';g.turn=0;g.openingRank=null;
    m.advance();
    const el=document.querySelector('.card[data-id="'+q.down[0].id+'"]');
    el.addEventListener('animationstart',e=>{
      if(e.animationName!=='lastTurn')return;
      window.flipAnimations=el.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('last'));
      window.flipAnimations.forEach(a=>a.pause());
    });
    el.click();
  });
  await p.waitForFunction(()=>window.flipAnimations?.length===3);
  for(const [id,t] of [['back',0],['edge',.5],['face',.98]]){
    await p.evaluate(t=>window.flipAnimations.forEach(a=>a.currentTime=t*a.effect.getTiming().duration),t);
    await shot('flip-'+id);
  }
  await p.evaluate(()=>{window.flipAnimations.forEach(a=>a.play());});
  await p.waitForSelector('#again');
  console.log('PASS ten reveal samples and final action');
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
