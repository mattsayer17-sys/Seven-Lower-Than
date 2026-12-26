'use strict';
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const url=require('node:url').pathToFileURL(require('node:path').resolve('dist/index.html')).href;
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,args:['--disable-gpu']});
 try {
 const page=await browser.newPage(), errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:320,height:568});
 await page.evaluateOnNewDocument(()=>{
   window.__MS_FAST=true;
   localStorage.setItem('ms.settings',JSON.stringify({players:3,format:'extreme',motion:'off',oneTap:true}));
 });
 for(const mode of ['up','blind','hand','pair','triple']){
   await page.goto(url);
   await page.waitForFunction(()=>window.__ms?.game()?.phase==='swap'&&document.querySelector('#bReady')?.offsetWidth);
   await page.evaluate(mode=>{
     const ms=window.__ms,g=ms.game(),[me,kit,bea]=g.players;
     const deck=[...g.draw,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];
     const card=rank=>deck.splice(deck.findIndex(c=>c.rank===rank),1)[0];
     for(const p of g.players)Object.assign(p,{hand:[],up:[],down:[],out:false});
     me.hand=[card('9'),card('5')];bea.hand=[card('K'),card('J')];
     const eight=card('8'),four=card('4');
     if(mode==='up'){kit.up=[eight];kit.down=[four];}
     else if(mode==='blind')kit.down=[eight,four];
     else {
       kit.hand=[eight];
       if(mode==='pair'||mode==='triple')kit.hand.push(card('8'));
       if(mode==='triple')kit.hand.push(card('8'));
       kit.up=[four];kit.down=[card('6')];
     }
     Object.assign(g,{phase:'play',turn:1,dir:1,pile:[card('6')],draw:[],burned:deck,openingRank:null,rng:()=>0});
     Object.assign(ms.ui(),{sel:[],intro:null,deal:null,hideui:false});
     window.firstMove=new Promise(resolve=>{
       const observer=new MutationObserver(()=>{
         if(g.pile.length<2)return;
         observer.disconnect();
         const status=document.querySelector('#status');
         resolve({pile:g.pile.map(c=>c.rank),turn:g.turn,follow:g.follow?.pi,active:document.querySelector('.lbl.active')?.id,text:status.textContent,fits:status.scrollWidth<=status.clientWidth});
       });
       observer.observe(document.querySelector('#table'),{childList:true,subtree:true,attributes:true});
     });
     ms.advance();
   },mode);
   const info=await page.evaluate(()=>window.firstMove);
   console.log(mode,info);
   await new Promise(r=>setTimeout(r,550));
   const after=await page.evaluate(()=>{
     const ms=window.__ms,g=ms.game();
     return {pile:g.pile.map(c=>c.rank),turn:g.turn,down:g.players[1].down.map(c=>c.rank),log:ms.ui().log?.slice(-2)};
   });
   console.log(after);
   if(process.argv.includes('--observe'))continue;
   if(mode==='pair'||mode==='triple'){
     const count=mode==='pair'?2:3;
     assert.equal(info.turn,1);assert.ok(info.text.includes(count+'×8'));assert.ok(info.fits);
     continue;
   }
   assert.equal(info.turn,0);assert.equal(info.follow,undefined);assert.equal(info.active,'lblMe');
   assert.ok(info.fits&&info.text.includes('Your turn'));
   assert.deepEqual(after.pile,['6','8']);assert.equal(after.turn,0);
   if(mode!=='hand')assert.deepEqual(after.down,['4']);
   const nine=await page.evaluate(()=>window.__ms.game().players[0].hand.find(c=>c.rank==='9').id);
   await page.click('.card[data-id="'+nine+'"]');
   await page.waitForFunction(()=>window.__ms.game().pile.some(c=>c.rank==='9'));
 }
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
