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
 await click('#boot');await p.waitForSelector('#boot',{hidden:true});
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
 assert.match(await p.$eval('#status',e=>e.textContent),/Red only, even Stingers, or another Joker/);
 assert.deepEqual(errors,[]);
 console.log('PASS formats, persistence, deck, Joker prompt');
 } finally {await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
