'use strict';
const assert=require('node:assert/strict');
const {handle}=require('../server/handler');
const {FakeDb,mineOf,lobbyOf}=require('../server/fakedb');
const {projectView}=require('../server/table');
const Online=require('../src/online');
const puppeteer=require('puppeteer-core');
const path=require('node:path');
(async()=>{
 const db=new FakeDb(), clients={}, pages={}, errors=[];
 db.revealMs=0;
 const ids=['alice','bert','cara'];
 for(const uid of ids){
   clients[uid]=new Online.Client({call:b=>handle(db,uid,b)});
   await clients[uid].profile(uid);
 }
 const code=await clients.alice.create({format:'extreme'},3);
 await clients.bert.join(code); await clients.cara.join(code); await clients.alice.start();
 const seats=db.t.shed_games[0].state.seats;
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',headless:true});
 try{
 await Promise.all(seats.map(async(uid,i)=>{
   const page=pages[uid]=await (await browser.createBrowserContext()).newPage();
   page.on('pageerror',e=>errors.push(e.message));
   await page.setViewport({width:[320,375,390][i],height:[640,812,844][i]});
   await page.exposeFunction('bridge',(op,b)=>{
     if(op==='call')return handle(db,uid,b);
     if(op==='mine')return mineOf(db,uid);
     if(op==='lobby')return lobbyOf(db,b);
     if(op==='view')return db.t.shed_views.find(v=>v.user_id===uid&&v.code===b);
   });
   await page.evaluateOnNewDocument(uid=>{
     window.__MS_FAST=true;
     window.__MS_TRANSPORT={uid,call:b=>window.bridge('call',b),mine:()=>window.bridge('mine'),view:c=>window.bridge('view',c),lobby:c=>window.bridge('lobby',c),chat:async()=>[],chatHead:async()=>0};
   },uid);
   await page.goto(require('node:url').pathToFileURL(path.resolve('dist/index.html')).href);
   await page.waitForFunction(()=>window.__ms?.game()&&!window.__ms.ui().busy);
   for(const sel of ['#bNew','#mode button[data-m="online"]','#rNew','.olRes']){
     await page.waitForSelector(sel,{timeout:7000});
     await page.$eval(sel,e=>e.click());
   }
   await page.waitForFunction(()=>window.__ms.game()?.online&&!window.__ms.ui().intro);
 }));
 for(const mode of ['hand','up','blind','miss']){
   const row=db.t.shed_games[0],g=row.state;
   Object.assign(g,{phase:'play',turn:0,dir:1,openingRank:null,pile:[],draw:[],lastEvent:null,follow:null});
   const card=(rank,id)=>({rank,id,suit:'H'});
   g.players.forEach((p,i)=>Object.assign(p,{out:false,ready:true,hand:[card(['K','J','9'][i],101+i),card('5',111+i)],up:[],down:[]}));
   const a=g.players[0],eight=card('8',100);
   if(mode==='hand')a.hand.push(eight);
   else {a.hand=[];a.down=[card('K',101),card('6',110)];if(mode==='up')a.up=[eight];else a.down.unshift(eight);}
   row.version++;
   for(const v of db.t.shed_views){v.version=row.version;v.view=projectView(g,seats.indexOf(v.user_id));}
   const all=f=>Promise.all(seats.map((u,i)=>f(pages[u],i)));
   await all(p=>p.evaluate(()=>window.__ms.remote().resync()));
   const tap=(i,id)=>pages[seats[i]].$eval('.card[data-id="'+id+'"]',el=>{
     el.click();
     if(window.__ms.ui().sel.length)document.querySelector('#bPlay').click();
   });
   let version=row.version;
   await tap(0,100);
   await all(p=>p.waitForFunction(v=>window.__ms.game().version===v&&!window.__ms.game().pending,{polling:100,timeout:7000},version+1));
   const states=await all(p=>p.evaluate(()=>{
     const s=document.querySelector('#status');
     return [s.textContent,document.querySelector('.lbl.active')?.id,document.querySelector('.lbl.skippedSeat')?.id,!document.querySelector('#trules') && s.scrollWidth<=s.clientWidth,window.__ms.ui().busy];
   }));
   console.log(mode,seats,states);
   states.forEach(([text,active,skip,fits],i)=>{
     assert.equal(active,['lblP2','lblP1','lblMe'][i]);
     assert.equal(skip,['lblP1','lblMe','lblP2'][i]);
     assert.ok(fits);assert.ok(text.includes(i===2?'Your turn':seats[2]+' to play'));
   });
   assert.equal(states[2][4],false);
   if(process.env.SHOTS)await all((p,i)=>p.screenshot({path:path.join(process.env.SHOTS,mode+i+'.png')}));
   for(const i of [0,1])await assert.rejects(clients[seats[i]].act({type:'play',ids:[101+i]},version+1),/turn|face-down|zone/i);
   if(mode==='miss'){
     await tap(0,101);
     version++;
     await all(p=>p.waitForFunction(v=>window.__ms.game().version===v&&!window.__ms.game().pending,{polling:100,timeout:7000},version+1));
     const after=db.t.shed_games[0].state;
     assert.deepEqual(after.pile.map(c=>c.rank),['8']);
     assert.equal(after.players[0].hand[0].rank,'K');
     assert.equal(after.turn,2);
     await assert.rejects(clients[seats[0]].act({type:'play',ids:[101]},version+1),/turn/i);
   }
   const player=pages[seats[2]];
   await player.click('.card[data-id="103"]');
   if(await player.evaluate(()=>window.__ms.ui().sel.length))await player.click('#bPlay');
   await all(p=>p.waitForFunction(v=>window.__ms.game().version===v&&!window.__ms.game().pending,{polling:100,timeout:7000},version+2));
   assert.deepEqual(db.t.shed_games[0].state.pile.map(c=>c.rank),['8','9']);
   assert.equal(db.t.shed_games[0].state.turn,0);
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
