'use strict';
const pp=require('puppeteer-core'),assert=require('node:assert/strict'),fs=require('node:fs');
const out=process.env.SHOTS||'../evidence/master';
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const b=await pp.launch({executablePath:process.env.CHROME_PATH});
 try{
 const p=await b.newPage(),errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,130))});
 await p.evaluateOnNewDocument(()=>{window.__MS_NO_STATS=true;window.__MS_TRANSPORT={uid:null,call:async()=>({status:503})}});
 await p.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
 await p.goto(require('node:url').pathToFileURL(require('path').resolve('dist-ios/index.html')).href);
 const click=async sel=>{await p.waitForSelector(sel,{visible:true});await p.$eval(sel,e=>e.click())};
 const shot=name=>p.screenshot({path:out+'/'+name+'.png'});
 assert.match(await p.$eval('.btag',e=>e.textContent),/Sh\*\*head or Shed/);
 await click('#boot');await p.waitForSelector('#boot',{hidden:true});
 await click('#firstRandom');
 await p.waitForSelector('#hPlay',{visible:true});
 for(const [width,height] of [[320,568],[375,667],[390,844],[393,852],[430,932],[844,390],[1024,1366]]){
   await p.setViewport({width,height,hasTouch:true,isMobile:true});
   await new Promise(r=>setTimeout(r,320));
   const checks=await p.evaluate(()=>[...document.querySelectorAll('.formation i')].map(el=>{
     const r=el.getBoundingClientRect();
     return [el.firstChild.className,r.x>=0&&r.y>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,r.y];
   }));
   await shot('home-'+width);
   assert.equal(checks.length,9);
   assert.equal(checks.filter(c=>c[0]==='back').length,3);
   assert.ok(checks.every(x=>x[1]),JSON.stringify({width,checks}));
   assert.ok(checks[0][2]<checks[3][2]&&checks[3][2]<checks[6][2]);
   console.log('PASS nine cards',width,height);
 }
 await p.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
 await click('#hPlay');
 for(const [name,count] of [['classic',4],['extreme',7],['house',4]]){
   await click('[data-format='+name+']');
   assert.equal(await p.$$eval('.formatCard',els=>els.length),count);
   await shot(name);
 }
 await click('#pickRules');assert.equal(await p.$('#rJoker'),null);await click('#rTr');
 await click('#tabGame');await click('[data-format=classic]');await click('[data-format=extreme]');
 const opts=()=>p.evaluate(()=>{const s=JSON.parse(localStorage.getItem('ms.settings'));return [s.format,!!s.jokers,s.transparentOn]});
 assert.deepEqual(await opts(),['extreme',false,true]);
 await p.reload();await click('#boot');await p.waitForSelector('#boot',{hidden:true});
 assert.deepEqual(await opts(),['extreme',false,true]);
 await click('#hPlay');await click('[data-format=house]');
 assert.equal(await p.$$eval('.formatCard',els=>els.length),5);
 await click('[data-format=extreme]');await click('#rNew');
 await p.waitForSelector('#trOk',{visible:true});await shot('extreme-guide');await click('#trOk');
 assert.equal(await p.$$eval('#cards .card',els=>els.length),54);
 assert.equal(await p.$$eval('#cards .jokerFace',els=>els.length),2);
 await p.evaluate(()=>{
 const g=__ms.game(),a=[g.draw,...g.players.flatMap(q=>[q.hand,q.up,q.down])],h=g.players[0].hand;
 const take=id=>{const z=a.find(z=>z.some(c=>c.id===id));return z.splice(z.findIndex(c=>c.id===id),1)[0]};
 const j=take(52);g.pile=[j];const q=take(53);h.push(q);g.phase='play';g.turn=0;g.openingRank=null;__ms.render();
 });
 await new Promise(r=>setTimeout(r,800));
 await shot('joker');
 assert.match(await p.$eval('#status',e=>e.textContent),/Include at least one red card or play a Joker/);
 const ids=await p.evaluate(()=>{
   const g=__ms.game(),me=g.players[0];
   const cards=[...g.pile,...g.draw,...g.players.flatMap(q=>[...q.hand,...q.up,...q.down])];
   const take=(rank,suit)=>cards.splice(cards.findIndex(c=>c.rank===rank&&(!suit||suit===c.suit)),1)[0];
   g.draw=[];g.pile=[take('Joker')];
   const queens=['H','S','C','D'].map(s=>take('Q',s));
   me.hand=[take('2','S'),take('6','H'),take('8','D'),...queens,take('Joker')];
   me.up=[take('4','S'),take('10','C'),take('A','D')];
   me.down=cards.splice(0,3);
   for(const q of g.players.slice(1)){q.hand=cards.splice(0,7);q.up=cards.splice(0,3);q.down=cards.splice(0,3)}
   g.burned=cards;__ms.ui().sel=[];__ms.render();
   return queens.map(c=>c.id);
 });
 const tapQ=i=>click('.card[data-id="'+ids[i]+'"]');
 const button=()=>p.$eval('#bPlay',e=>e.textContent);
 await tapQ(1);
 assert.equal(await button(),'Play 4 Qs');
 await new Promise(r=>setTimeout(r,550));await shot('joker-queens');
 await tapQ(0);assert.equal(await button(),'Play 3 Qs, keep 1');
 await tapQ(3);assert.equal(await button(),'Play 3 Qs, keep 1');
 await tapQ(2);assert.equal(await button(),'Play 2 Qs, keep 2');
 await tapQ(0);await tapQ(2);await click('#bPlay');
 await p.waitForFunction(()=>__ms.game().lastEvent?.burned && __ms.game().lastEvent.cards.length===4);
 assert.deepEqual(errors,[]);
 console.log('PASS formats, persistence, deck, Joker prompt');
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
