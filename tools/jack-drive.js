'use strict';
const assert=require('node:assert/strict');
const puppeteer=require('puppeteer-core');
const {handle}=require('../server/handler');
const {FakeDb,lobbyOf,mineOf}=require('../server/fakedb');
const Table=require('../server/table');
const Shed=require('../src/engine');
const url=require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2]||'dist-ios/index.html')).href;
async function run(browser) {
 const db=new FakeDb();db.botGap=0;db.revealMs=0;
 const cmd=async(uid,op,data={})=>{
   const res=await handle(db,uid,{op,v:3,...data});
   assert.equal(res.status,200,JSON.stringify(res.body));return res.body;
 };
 await cmd('one','profile',{name:'Alex'});await cmd('two','profile',{name:'Sam'});
 const {code}=await cmd('one','create',{rules:{format:'extreme'},max:5});
 await cmd('two','join',{code});
 // Repeat the same deal when comparing the released and candidate clients.
 const random=Math.random;
 try { Math.random=Shed.mulberry32(3802);await cmd('one','start',{code}); }
 finally { Math.random=random; }
 for(const id of ['one','two'])await cmd(id,'act',{code,action:{type:'ready'}});
 const row=()=>db.t.shed_games[0],view=id=>db.t.shed_views.find(v=>v.user_id===id);
 const g=row().state, me=g.players[0], other=g.players[1];
 const deck=[...g.draw,...g.players.flatMap(p=>[...p.hand,...p.up])];
 const take=rank=>{
   const index=deck.findIndex(c=>c.rank===rank);
   assert.ok(index>=0,rank);
   return deck.splice(index,1)[0];
 };
 me.up=['Joker','A','9'].map(take);me.hand=[];
 other.hand=['J','6'].map(take);other.up=[];
 g.pile=[take('5')]; g.draw=[];g.openingRank=null;g.turn=1;
 g.burned=deck;
 let shown={...view('one'),view:structuredClone(Table.projectView(g,0))};
 const sent=[];
 const ctx=await browser.createBrowserContext(),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.setViewport({width:320,height:568,hasTouch:true,isMobile:true});
 await p.exposeFunction('bridge',(op,b)=>op==='view'?shown:op==='mine'?mineOf(db,'one'):op==='lobby'?lobbyOf(db,code):b.op==='nudge'?{status:200,body:{moved:false}}:(b.op==='act' && sent.push(b.action),handle(db,'one',b)));
 await p.evaluateOnNewDocument(fast=>{
   window.__MS_FAST=fast;
   window.__MS_TRANSPORT={uid:'one',call:b=>bridge('call',b),mine:()=>bridge('mine'),lobby:()=>bridge('lobby'),view:()=>bridge('view')};
 },!process.env.REAL_MOTION);
 await p.goto(url+'?play=home');
 const click=async s=>{await p.waitForSelector(s);await p.$eval(s,e=>e.click())};
 if(process.env.REAL_MOTION){
   await p.waitForSelector('#boot',{hidden:true});
   await click('#hOnline');
 }else{
   await click('#bNew');await click('#mode button[data-m=online]');await click('#rNew');
 }
 await click('.olRes');
 await p.waitForFunction(()=>__ms.game()?.online&&!__ms.ui().intro&&!__ms.ui().hideui);
 const card=c=>'#cards .card[data-id="'+c.id+'"]';
 const [joker,ace,nine]=me.up.map(card);
 await p.evaluate(()=>__ms.setSettings({oneTap:true}));
 await p.waitForSelector(nine);
 await p.tap(nine);
 await cmd('two','act',{code,action:{type:'play',ids:[other.hand[0].id]}});
 shown=structuredClone(view('one'));
 await p.evaluate(()=>__ms.remote().pollNow());
 await p.tap(nine);
 await p.waitForFunction(v=>__ms.game().version===v && !__ms.ui().busy,{},shown.version);
 assert.ok(await p.$(nine+'.dim:not(.tap)'));
 assert.ok(await p.$(ace+'.tap:not(.dim)'));
 assert.ok(await p.$(joker+'.tap:not(.dim)'));
 await p.tap(nine);
 await click(nine);
 assert.deepEqual(sent,[]);
 assert.deepEqual(await p.evaluate(()=>[__ms.game().pile.at(-1).rank,__ms.game().players[0].hand.length,__ms.game().turn]),['J',0,0]);
 if(process.env.SHOTS)await p.screenshot({path:require('path').join(process.env.SHOTS,'jack-320.png')});
 await p.tap(ace);
 await p.waitForFunction(()=>__ms.game().pile.at(-1)?.rank==='A'&&!__ms.game().pending);
 assert.equal(sent.length,1);
 assert.deepEqual(sent[0].ids,[me.up[1].id]);
 assert.deepEqual(errors,[]);
 console.log('PASS online Jack arrival, nine disabled, no action sent, Ace played');
}
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
 try{await run(browser)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
