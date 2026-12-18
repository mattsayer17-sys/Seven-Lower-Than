'use strict';
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const {handle}=require('../server/handler');
const {FakeDb,lobbyOf,mineOf}=require('../server/fakedb');
const Online=require('../src/online');
const Shed=require('../src/engine');
const url=require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2]||'dist-ios/index.html')).href;
async function run(browser,n) {
 const db=new FakeDb();db.botGap=0;db.revealMs=0;
 const cmd=async(uid,op,data={})=>{
   const res=await handle(db,uid,{op,v:3,...data});
   assert.equal(res.status,200,JSON.stringify(res.body));return res.body;
 };
 await cmd('one','profile',{name:'Alex'});await cmd('two','profile',{name:'Sam'});
 const {code}=await cmd('one','create',{rules:{format:'extreme'},max:5});
 await cmd('two','join',{code});
 for(let i=2;i<n;i++)await cmd('one','add_bot',{code});
 // Repeat the same deal when comparing the released and candidate clients.
 const random=Math.random;
 try { Math.random=Shed.mulberry32(3800+n);await cmd('one','start',{code}); }
 finally { Math.random=random; }
 for(const id of ['one','two'])await cmd(id,'act',{code,action:{type:'ready'}});
 const row=()=>db.t.shed_games[0],view=id=>db.t.shed_views.find(v=>v.user_id===id);
 let shown=structuredClone(view('one'));
 const ctx=await browser.createBrowserContext(),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
 await p.exposeFunction('bridge',(op,b)=>op==='view'?shown:op==='mine'?mineOf(db,'one'):op==='lobby'?lobbyOf(db,code):b.op==='nudge'?{status:200,body:{moved:false}}:handle(db,'one',b));
 await p.evaluateOnNewDocument(fast=>{
   window.__MS_FAST=fast;
   window.__MS_TRANSPORT={uid:'one',call:b=>bridge('call',b),mine:()=>bridge('mine'),lobby:()=>bridge('lobby'),view:()=>bridge('view')};
 },!process.env.REAL_MOTION);
 await p.goto(url);
 const click=async s=>{await p.waitForSelector(s);await p.$eval(s,e=>e.click())};
 if(process.env.REAL_MOTION){
   await p.waitForSelector('#boot',{hidden:true});
   await click('#hOnline');
 }else{
   await click('#bNew');await click('#mode button[data-m=online]');await click('#rNew');
 }
 await click('.olRes');
 await p.waitForFunction(()=>__ms.game()?.online&&!__ms.ui().intro&&!__ms.ui().hideui);
 await p.evaluate(()=>{
   window.rows=()=>__ms.game().players.map(pl=>pl.hand.map(c=>document.querySelector('#cards .card[data-id="'+c.id+'"]')));
   window.oldRows=rows();
 });
 let swaps=0,slots=0;
 for(let step=0;step<5;step++){
   // Deliver two successive moves in one poll, as on a delayed connection.
   const original=structuredClone(row().state);
   for(let i=0;i<2;i++){
     const g=row().state,id=g.seats[g.turn];
     if(g.bots.includes(g.turn)){assert.ok((await cmd('one','nudge',{code})).moved);continue}
     const mine=Online.fromView(view(id).view),groups=Shed.legalGroups(mine,0);
     const action=groups.length?{type:'play',ids:[groups[0][0].id]}:{type:'pickup'};
     await cmd(id,'act',{code,action});
   }
   const stable=original.players.map((pl,i)=>i&&pl.hand.length&&JSON.stringify(pl.hand)===JSON.stringify(row().state.players[i].hand)?i:0).filter(Boolean);
   shown=structuredClone(view('one'));
   await p.evaluate(()=>__ms.remote().pollNow());
   await p.waitForFunction(v=>__ms.game().version===v,{},shown.version);
   const stats=await p.evaluate(stable=>{
     const current=rows(),result={changed:0,total:0,backs:0};
     for(const i of stable)current[i].forEach((el,j)=>{
       result.total++;if(!el||el!==oldRows[i][j])result.changed++;
       if(el?.classList.contains('down'))result.backs++;
     });
     window.oldRows=current;return result;
   },stable);
   assert.equal(stats.total,stats.backs);slots+=stats.total;swaps+=stats.changed;
 }
 console.log(n,'seats,',n-2,'CPUs, unchanged opponent hand slots',slots,'reassigned elements',swaps);
 await ctx.close();assert.deepEqual(errors,[]);assert.ok(slots>0);return swaps;
}
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
 try{const total=await run(browser,5)+await run(browser,4);assert.equal(total,0)}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
