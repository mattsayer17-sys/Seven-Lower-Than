// Real touch navigation on an isolated local profile, plus a fast results check.
'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const out = process.env.SHOTS || '../evidence/ux';
fs.mkdirSync(out,{recursive:true});
const url = require('node:url').pathToFileURL(path.resolve(process.argv[2] || 'dist-ios/index.html')).href;
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome'});
 try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(45000);
  const ev=(fn,...a)=>page.evaluate(fn,...a);
  const shot=async name=>{
   await new Promise(r=>setTimeout(r,400));
   await page.screenshot({path:path.join(out,name+'.png')});
  };
  const size=(width,height)=>page.setViewport({width,height,hasTouch:true});
  const visible=sel=>page.waitForSelector(sel,{visible:true});
  await page.evaluateOnNewDocument(()=>{
   window.__MS_TRANSPORT={mine:async()=>[]};
  });
  const onlineAndBack=async()=>{
   await page.tap('#hOnline');
   await visible('#olMake');await visible('#olJoin');
   assert.equal(await page.$('#rNew'),null);
   await shot('online');
   await page.tap('#olClose');
   await visible('#hOnline');
  };
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await size(390,844);
  await page.goto(url);
  await visible('#firstName');
  await shot('nickname');
  await page.tap('#firstName');
  await page.keyboard.type('River');
  await page.tap('#firstSave');
  await visible('#hQuick.primary');
  await shot('first');
  assert.deepEqual(await ev(()=>Array.from(document.querySelectorAll('.homeBtns button,.homeHelp button'),b=>b.id)),
    ['hQuick','hDaily','hOnline','hPlay','hHow']);
  await page.tap('#hPlay');await visible('#rClose');
  await page.tap('[data-format="extreme"]');
  assert.match(await page.$eval('.formatInfo',el=>el.textContent),/Two Jokers/);
  assert.equal(await page.$eval('#pickRules',el=>el.getBoundingClientRect().height),0);
  await shot('extreme');
  await page.tap('[data-format="house"]');await visible('#pickRules');
  await page.tap('#rClose');await visible('#hProfile');
  await page.tap('#hProfile');await visible('#pName');
  await page.tap('#pName');
  await page.waitForFunction(()=>{const f=document.querySelector('#pName');return f.selectionStart===0 && f.selectionEnd===f.value.length;});
  assert.ok(await page.$eval('#pName',e=>parseFloat(getComputedStyle(e).fontSize)>=16));
  await page.keyboard.type('Willow');
  await page.keyboard.press('Enter');
  assert.equal(await page.$eval('#pNote',e=>e.textContent),'Name saved');
  assert.ok(await ev(()=>document.activeElement.id!=='pName'));
  await page.tap('#pClose');await visible('#hQuick');
  assert.equal(await ev(()=>window.__ms.prof().name),'Willow');
  await onlineAndBack();
  await page.tap('#hOnline');await visible('#olEdit');await page.tap('#olEdit');
  await page.$eval('#olName',el=>el.select());await page.type('#olName','Marlow');
  await page.tap('#olEdit');await page.tap('#olClose');
  await page.reload();await visible('#hOnline');await page.tap('#hOnline');await visible('#olMeName');
  assert.equal(await page.$eval('#olMeName',el=>el.textContent),'Marlow');
  console.log('PASS online name saved on Done without creating a room, persists across reload');
  await page.tap('#olClose');
  await page.keyboard.press('Escape');
  await visible('#hQuick.primary');
  await ev(()=>{
   const p=window.__ms.prof();
   p.ach.tour=Date.now();
   localStorage.setItem('ms.profiles',JSON.stringify({cur:p.id,list:[p]}));
  });
  await page.reload();
  await visible('#hQuick.primary');
  console.log('PASS Quick game stays first across profile milestones');
  await ev(()=>{
   const p=window.__ms.prof();
   p.g=9;
   p.h2h['cpu-hard']={w:5,l:4};
   for(let i=0;i<3;i++) p.daily[new Date(Date.now()-i*86400000).toISOString().slice(0,10)]={res:'win',turns:78,picked:3};
   localStorage.setItem('ms.profiles',JSON.stringify({cur:p.id,list:[p]}));
   localStorage.setItem('ms.settings',JSON.stringify({...window.__ms.settings(),mode:'online',format:'house',cpu:['hard','normal','normal','normal'],transparentOn:true,transparentRank:'4'}));
  });
  await page.reload();
  await visible('#hQuick.primary');
  assert.match(await page.$eval('#hQuick',e=>e.textContent),/5 – 4 CPU Hard/);
  assert.match(await page.$eval('#hDaily',e=>e.textContent),/78 turns · 3-day streak/);
  for(const [w,h] of [[390,844],[320,568],[844,390],[375,667]]){
   await size(w,h);
   await new Promise(r=>setTimeout(r,350));
   await shot('home-'+w);
   const bad=await ev(()=>[...document.querySelectorAll('.club button')].filter(el=>{
    const b=el.getBoundingClientRect();
    return b.width<44||b.height<44||b.top<0||b.left<0||b.bottom>innerHeight+1||b.right>innerWidth+1||el.scrollWidth>el.clientWidth+1;
   }).map(el=>el.id));
   assert.deepEqual(bad,[],w+' home buttons');
   console.log('PASS returning home fits, every button at least 44x44 CSS pixels',w,h);
  }
  await size(390,844);
  await onlineAndBack();
  console.log('PASS first and returning players reach create and join directly, Back restores home');
  await page.tap('#hPlay');await visible('#rClose');await page.tap('#rClose');await visible('#hQuick');
  await page.tap('#hQuick');await visible('#qDeal');
  await shot('quick-game');
  await page.tap('#qBack');await visible('#hQuick');
  await page.tap('#hQuick');await visible('#qDeal');await page.tap('#qDeal');await visible('#bReady');
  assert.deepEqual(await ev(()=>{const g=window.__ms.game();return [g.phase,g.players.length,g.meta.online,g.meta.keys[0],g.players[1].rp,window.__ms.settings().mode,g.rules.ranks['4'].effect];}),['swap',2,false,'cpu-hard',.02,'online','transparent']);
  console.log('PASS Quick play deals locally with saved difficulty and house rules, online setup preference retained');
  for (const [width,height] of [[320,568],[390,844]]) {
    await size(width,height);
    await page.tap('#bRules');await visible('#lX');
    for (const part of [0,.5,1]) {
      const reachable=await ev(f=>{
        const sheet=document.querySelector('#modal .sheet'), x=document.querySelector('#lX');
        sheet.scrollTop=(sheet.scrollHeight-sheet.clientHeight)*f;
        const b=x.getBoundingClientRect();
        return b.width>=44 && b.height>=44 && document.elementFromPoint(b.x+22,b.y+22)===x;
      },part);
      assert.ok(reachable,'close pinned '+part);
    }
    await shot('rules-scrolled-'+width);
    await page.tap('#lX');await page.waitForSelector('#modal.hidden');
    console.log('PASS pinned rules Close at top, middle and bottom',width);
  }
  await page.tap('#bHome');await visible('#hQuick');
  await page.tap('#hQuick');await visible('#qDeal');
  await page.tap('#qCount [data-value="3"]');
  for (const [level, hint] of [['hard','extra turns'],['normal','big piles'],['easy','one swap']]) {
    await page.tap('#qLevel [data-value="'+level+'"]');
    assert.ok(await page.$eval('#qTip',(el,s)=>el.textContent.includes(s),hint));
    assert.equal(await page.$eval('#qLevel .on',el=>el.dataset.value),level);
  }
  await page.tap('#qDeal');await visible('#bReady');
  await visible('#trX');await page.tap('#trX');
  assert.equal(await page.$('#trules'),null);
  assert.deepEqual(await ev(()=>window.__ms.game().players.slice(1).map(p=>p.rp)),[.4,.4,.4]);
  await page.tap('#bReady');await page.waitForFunction(()=>window.__ms.game().phase==='play');await visible('#bHome');await page.tap('#bHome');await visible('#goHome');
  await page.tap('#goHome');await visible('#hQuick');
  console.log('PASS logo returns home from swap and active play, no repeated rules, three Easy opponents');
  await page.reload();await visible('#hQuick');
  assert.match(await page.$eval('#hQuick',e=>e.textContent),/3 computer players/);
  await page.tap('#hQuick');await visible('#qDeal');await page.tap('#qDeal');await visible('#bReady');
  assert.equal(await ev(()=>window.__ms.game().players.length),4);
  console.log('PASS four-seat quick deal');
  await page.evaluateOnNewDocument(()=>{window.__MS_FAST=true;localStorage.clear()});
  await page.reload();
  await page.waitForFunction(()=>{
   const g=window.__ms.game(), ui=window.__ms.ui();
   if(ui.intro || ui.busy) return false;
   if(g.phase==='swap') document.querySelector('#bReady')?.click();
   return g.phase==='play' && g.turn===0 && !ui.busy;
  },{polling:30,timeout:90000});
  // A single legal move away from victory. The UI handles the play, score and navigation.
  await ev(()=>{
   const g=window.__ms.game(), me=g.players[0];
   g.burned.push(...me.hand.splice(1),...me.up.splice(0),...me.down.splice(0),...g.draw.splice(0),...g.pile.splice(0));
   g.openingRank=null;
   window.__ms.render();
   document.querySelector('#cards .card[data-id="'+me.hand[0].id+'"]').click();
   document.querySelector('#bPlay').click();
  });
  await visible('.soloScore');await shot('result');
  assert.ok(await ev(()=>document.querySelectorAll('#modal .savenudge,#modal .adline,#modal .fbask').length<=1));
  for(const [width,height] of [[320,568],[844,390]]){
   await size(width,height);
   await shot('result-'+width);
   assert.ok(await ev(()=>[...document.querySelectorAll('.resultActions button')].every(b=>{
    const r=b.getBoundingClientRect();
    return r.top>=0 && r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.height>=44;
   })),'results actions fit '+width);
  }
  await size(390,844);
  const tally=await page.$eval('.soloScore span',e=>e.textContent);
  assert.equal(tally,'You 1 – 0 CPU Medium');
  await page.tap('#endHome');await visible('#hQuick');
  assert.equal(await page.$eval('#hQuick small',e=>e.textContent),tally);
  await page.tap('#hProfile');await visible('#pName');
  await page.$eval('#pName',el=>{el.value='Matty boom-boom';el.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.tap('#pClose');await visible('#hQuick');
  assert.equal(await page.$eval('#hQuick small',e=>e.textContent),'Matty boom-boom 1 – 0 CPU Medium');
  for (const [w,h] of [[320,568],[375,667],[390,844],[430,932],[1024,1366]]) {
    await size(w,h);
    await page.tap('#hProfile');await visible('#pName');
    await page.tap('#pName');
    await page.waitForFunction(()=>{const f=document.querySelector('#pName');return f.selectionEnd===f.value.length && !f.selectionStart;});
    await page.keyboard.type('WWWWWWWWWWWWWWWW');
    await page.tap('#pSave');await page.tap('#pClose');await visible('#hQuick');
    assert.ok(await ev(()=>{
      const sheet=document.querySelector('#modal .sheet');
      sheet.scrollLeft=200;
      const r=document.querySelector('#hQuick').getBoundingClientRect();
      return !sheet.scrollLeft && !scrollX && Math.abs(r.left+r.right-innerWidth)<2 && r.left>=0;
    }),'home centred at '+w);
  }
  assert.deepEqual(errors,[]);
  console.log('PASS completed game and home show identical record, no page errors',tally);
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
