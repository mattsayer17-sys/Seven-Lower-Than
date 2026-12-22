// Exercise the actual title, deal and swaps. Optionally sample the deal timeline
// in a second run for a video. Sampling never supplies a gameplay result.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const puppeteer = require('puppeteer-core');
const out = process.env.SHOTS || '../evidence/movement';
const file = require('node:url').pathToFileURL(path.resolve(process.argv[2] || 'dist-ios/index.html')).href;
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH,protocolTimeout:120000});
 try {
  const page = await browser.newPage(), errors=[];
  page.setDefaultTimeout(60000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:390,height:844,hasTouch:true});
  await page.evaluateOnNewDocument(()=>{
    window.__MS_NO_STATS=true;
    const animate=Element.prototype.animate;
    window.moves=[];
    Element.prototype.animate=function(frames, timing){
      const a=animate.call(this,frames,timing);
      if(frames[0].translate){
        const id=Number(this.dataset.id);
        queueMicrotask(()=>{
          if(!this.classList.contains('turning'))return;
          const face=this.querySelector('.front'), back=this.querySelector('.back');
          const opacity=el=>el.getAnimations().some(a=>a.effect?.getKeyframes().some(k=>k.opacity==='0'));
          if(!opacity(face)||!opacity(back))window.faceLeak=true;
          const badge=face.querySelector('.rsym');
          if(badge && getComputedStyle(badge).display!=='none')window.faceLeak=true;
          window.turnChecks=(window.turnChecks||0)+1;
        });
        const record={id,delay:timing.delay,duration:timing.duration,start:frames[0],mid:frames[7],end:frames.at(-1)};
        window.moves.push(record);
        queueMicrotask(()=>{record.kind=a.id;});
      }
      return a;
    };
    // Freeze only the title for size checks. Gameplay below uses the real clock.
    const timer=window.setTimeout;
    window.setTimeout=(cb,ms,...args)=>{
      if(ms===6760){
        window.launchDuration=ms;
        return timer(cb,60000,...args);
      }
      return timer(cb,ms,...args);
    };
  });
  const ev=(fn,...args)=>page.evaluate(fn,...args);
  const click=s=>page.$eval(s,e=>e.click());
  const shot=name=>page.screenshot({path:path.join(out,name+'.png')});
  await page.goto(file);
  await page.waitForSelector('.titleFan i');
  assert.equal(await ev(()=>getComputedStyle(document.querySelector('.bs1')).animationDuration),'2s');
  const sampleLogos=ms=>ev(t=>{
    for(const a of document.querySelector('#boot').getAnimations({subtree:true})){
      a.pause();a.currentTime=t;
    }
    return ['.bs1','.bs2'].map(s=>Number(getComputedStyle(document.querySelector(s)).opacity));
  },ms);
  assert.deepEqual(await sampleLogos(1000),[1,0]);
  await shot('studio');
  for(const t of [1800,1990,2000,2010,2100]) assert.ok((await sampleLogos(t)).includes(0));
  assert.deepEqual(await sampleLogos(3000),[0,1]);
  assert.equal(await ev(()=>window.launchDuration),6760);
  for(const [width,height] of [[390,844],[320,568],[844,390]]){
    await page.setViewport({width,height,hasTouch:true});
    await wait(200);
    const visible=await ev(()=>[...document.querySelectorAll('#boot .titleFan i,.bt,.btag')].every(el=>{
      const b=el.getBoundingClientRect();
      return b.top>=0&&b.left>=0&&b.right<=innerWidth&&b.bottom<=innerHeight;
    }));
    await shot('title-'+width);
    assert.ok(visible,'clipped title at '+width);
  }
  console.log('PASS title size 390, 320 and landscape 844');
  await page.setViewport({width:390,height:844,hasTouch:true});
  await page.tap('#boot');
  await page.waitForSelector('#boot',{hidden:true});
  await page.waitForSelector('#firstRandom, #hPlay',{visible:true});
  await page.evaluate(()=>document.querySelector('#firstRandom')?.click());
  await shot('home');
  await click('#hPlay');
  await click('#rNew');
  await page.waitForSelector('#trOk',{visible:true});
  const deal=await ev(()=>({moves:window.moves.filter(m=>m.kind==='deal'),ids:window.__ms.game().dealOrder,
    active:document.querySelectorAll('.in-flight').length, busy:window.__ms.ui().busy}));
  fs.writeFileSync(path.join(out,'deal.json'),JSON.stringify(deal,null,2));
  assert.equal(deal.moves.length,18);
  assert.deepEqual(deal.moves.sort((a,b)=>a.delay-b.delay).map(m=>m.id),deal.ids);
  assert.equal(deal.active,0);
  assert.ok(await ev(()=>window.turnChecks>0 && !window.faceLeak),'turns hide the opposite plane and action symbols');
  assert.equal(deal.busy,false);
  console.log('PASS 18 cards in seat order, interval',deal.moves[1].delay,'ms, flight',deal.moves[0].duration,'ms, no residual animations');
  await click('#trOk');await wait(800);await shot('green');
  await click('#bNew');await click('#tabLook');await click('#sw [data-f="navy"]');await click('#rClose');
  await wait(850);await shot('navy');
  const pair=await ev(()=>{const p=window.__ms.game().players[0];return [p.hand[0].id,p.up[0].id];});
  const card=id=>'#cards .card[data-id="'+id+'"]';
  await click(card(pair[0]));await wait(350);await shot('selected');
  await click(card(pair[1]));await wait(600);
  const swap=await ev(()=>window.moves.filter(m=>m.kind==='swap'));
  assert.equal(swap.length,2);
  console.log('PASS hand and face-up exchange, two paths');
  await click('#bReady');
  await page.waitForFunction(()=>window.__ms.game().phase==='play'&&!window.__ms.ui().busy&&window.__ms.game().turn===0);
  await ev(()=>{
    const g=window.__ms.game(), group=window.Shed.legalGroups(g,0)[0];
    const $=id=>document.querySelector('#cards .card[data-id="'+id+'"]');
    if(group){$(group[0].id).click();document.querySelector('#bPlay').click();}
    else document.querySelector('#bPick').click();
  });
  await wait(1100);
  console.log('Gameplay',await ev(()=>window.moves.slice(18).map(m=>m.kind)));
  assert.ok(await ev(()=>window.moves.some(m=>m.kind==='play')));
  assert.ok(await ev(()=>!window.faceLeak),'refill must mask the back-facing side');
  const checkInvisible = async reduced => ev(reduce=>{
    const game=window.__ms.game();
    const four=[...game.draw,...game.pile,...game.burned,...game.players.flatMap(p=>[...p.hand,...p.up,...p.down])].find(c=>c.rank==='4');
    const el=document.querySelector('#cards .card[data-id="'+four.id+'"]').cloneNode(true);
    el.className='card ghosting';
    document.querySelector('#cards').append(el);
    const face=el.querySelector('.front');
    const anim=face.getAnimations().find(a=>a.animationName==='ghosting');
    const sample=()=>[Number(getComputedStyle(face).opacity),getComputedStyle(face).filter];
    try {
      if(reduce) return [!!anim,...sample()];
      anim.pause();
      const timing=anim.effect.getTiming();
      return [timing.iterations===Infinity,...[0,.25,.75,1,1.75,2].map(f=>{anim.currentTime=f*timing.duration;return sample();})];
    } finally {el.remove();}
  },reduced);
  const solid=[1,'none'];
  const transparent=[.12,'none'];
  assert.deepEqual(await checkInvisible(false),[true,solid,solid,transparent,solid,transparent,solid]);
  console.log('PASS 4 starts solid and alternates continuously across two full cycles');
  await page.reload();
  assert.equal(await ev(()=>window.launchDuration),6760);
  assert.equal(await ev(()=>getComputedStyle(document.querySelector('.bs1')).animationDuration),'2s');
  await page.tap('#boot'); await page.waitForSelector('#boot',{hidden:true});
  console.log('PASS first title 6760ms, returning title 6760ms, tap to dismiss');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.reload();
  assert.equal(await page.$('#boot'),null);
  await click('#hPlay');await click('#rNew');await page.waitForSelector('#bReady',{visible:true});
  await page.waitForSelector('#trOk',{visible:true});
  await click('#trOk');
  assert.equal(await ev(()=>window.moves.length),0);
  assert.deepEqual(await checkInvisible(true),[false,...solid]);
  console.log('PASS reduced motion skips the splash and all card flights');
  assert.deepEqual(errors,[]);
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
