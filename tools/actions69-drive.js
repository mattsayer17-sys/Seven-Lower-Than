// One tap lifts a group. Tap a lifted card to keep it back, then Play sends the selection.
// Usage: node tools/actions69-drive.js dist/index.html
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; localStorage.clear(); });
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
  page.on('console',m=>console.log(m.text())); const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 1200) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(50); } throw new Error('timeout: ' + label); };
  await until(() => window.__ms && window.__ms.game(), 'app');
  // to my go, with an empty pile and a hand holding a pair of 4s (one at each end) and a few others
  await until(()=>document.querySelector('#bReady')?.offsetWidth, 'lock');
  const check = async id => {
    const r=await ev(id=>{const n=document.querySelector(id),q=n.getBoundingClientRect();return [q.top/innerHeight,q.bottom/innerHeight,document.elementFromPoint(q.x+q.width/2,q.y+q.height/2)?.id]},id);
    console.log(id,r);assert.equal('#'+r[2],id);assert.ok(r[0]>.55 && r[1]<=1);
  };
  await check('#bReady');
  const setup = () => ev(() => {
    document.querySelectorAll('#coach').forEach(e => e.remove());
    const g = window.__ms.game(), me = g.players[0];
    if (g.phase === 'swap') { const b = document.querySelector('#bReady'); if (b) b.click(); }
    return g.phase === 'play' && g.turn === 0 && !window.__ms.ui().busy;
  });
  for (let i = 0; i < 600 && !(await setup()); i++) { await ev(() => { const g = window.__ms.game(); if (g.phase === 'play' && g.turn !== 0) window.__ms.advance && 0; }); await wait(50); }
  const deal = () => ev(() => {
    const g = window.__ms.game(), me = g.players[0], all = g.draw.concat(me.hand);
    const pool = [all,me.up,me.down,...g.players.slice(1).flatMap(p=>[p.up,p.hand,p.down]),g.pile,g.burned];
    const five = ['3','4','4','5','K'].map(rank=>{
      const row=pool.find(row=>row.some(c=>c.rank===rank));
      const idx=row.findIndex(c=>c.rank===rank);
      if(row===all)return all.splice(idx,1)[0];
      return row.splice(idx,1,all.pop())[0]
    });
    const nines=[five[1],five[2]];
    g.draw=all.concat(g.pile);
    me.hand = five;
    g.openingRank = null; // This fixture replaces the opening deal with a mid-game turn.
    g.pile = []; window.__ms.ui().sel = []; window.__ms.render();
    return nines.map(c => c.id);
  });
  let [a, b] = await deal();
  // tap the middle 4 once: both lift, nothing played
  await ev(id => document.querySelector('.card[data-id="' + id + '"]').click(), b);
  assert.deepEqual((await ev(() => window.__ms.ui().sel)).sort(), [a, b].sort(), 'one tap lifts both 4s');
  assert.equal(await ev(() => window.__ms.game().pile.length), 0);
  await check('#bPlay');
  await ev(()=>window.__ms.setSettings({motion:'off'})); for(const [width,height] of [[320,568],[390,844],[820,1180]]) {
    await page.setViewport({width,height}); await wait(500);
    for(const mode of ['pair','large','mixed','pickup','done','skip']){
      await ev(mode=>{
        const ms=window.__ms,g=ms.game(),p=g.players[0],all=p.hand.concat(g.draw,g.pile);g.pile=[];
        if(mode==='mixed'){window.saved=[...all];p.hand=[all[1]];window.oldUp=p.up[0];p.up[0]=all[2];p.up[0]._uslot=0;g.burned.push(...all.filter(c=>c!==all[1]&&c!==all[2]),window.oldUp);g.draw=[];ms.ui().sel=[all[1].id,p.up[0].id]}
        else {p.hand=all.slice(0,mode==='large'?22:5);g.draw=all.slice(p.hand.length);ms.ui().sel=p.hand.slice(1,3).map(c=>c.id)}
        g.follow=null;p.out=false;
        if(mode==='pickup'){g.openingRank=null;window.ranks=p.hand.map(c=>c.rank);p.hand.forEach(c=>c.rank='4');g.pile=[g.draw.pop()];window.topRank=g.pile[0].rank;g.pile[0].rank='K';ms.ui().sel=[]}
        if(mode==='done'){p.hand.forEach((c,i)=>c.rank=window.ranks[i]);g.draw[g.draw.length-1].rank=window.topRank;g.follow={pi:0,rank:'4',last:p.hand[0],count:1};g.players[1].out=true;ms.ui().sel=[]}
        if(mode==='skip'){p.out=true;g.players[1].out=false;ms.ui().sel=[]}
        ms.render()
      },mode);
      await ev(()=>window.__ms.react({type:'play',pi:0,skipped:1,skippedAll:[1]}));
      await wait(300);
      assert.ok(await ev(()=>document.querySelector('#chips')?.offsetWidth===0));
      if(mode==='pair'){
        assert.ok(await ev(()=>{
          const bubble=document.createElement('div');
          bubble.className='bubble incoming';
          bubble.dataset.sender='Long player name';
          bubble.textContent='Absolute robbery';
          document.querySelector('#fx').appendChild(bubble);
          bubble.style.animation='none';
          const b=bubble.getBoundingClientRect(), q=document.querySelector('#bPlay').getBoundingClientRect();
          const t=document.querySelector('#fx').getBoundingClientRect();
          return b.left>=t.left && b.top>=t.top && b.bottom<q.top && b.right<t.left+t.width*.35;
        }),'incoming phrase clears central pile and Play');

        await page.click('#chatBtn');
        const text=await ev(()=>document.querySelector('#chatPanel #chips')?.innerText);
        assert.match(text,/Too slow/);
        assert.ok(await ev(()=>{
          const panel=document.querySelector('#chatPanel'),fx=document.querySelector('#fx');
          fx.querySelector('.bubble.incoming')?.remove();
          return +getComputedStyle(panel).zIndex>+getComputedStyle(fx).zIndex;
        }),'open panel above bubbles');
        await page.click('#chatMin');
        await ev(()=>{window.__ms.react({type:'follow',pi:1,matched:true});window.__ms.render()});
        assert.ok(await ev(()=>document.querySelector('#chips')?.offsetWidth===0));
      }
      if(mode==='pickup'){await check('#bPick');continue}
      if(mode==='done'){await check('#bDone');continue}
      if(mode==='skip'){await check('#bSkip');continue}
      await check('#bPlay');
      const r=await ev(()=>{
        const b=document.querySelector('#bPlay'),q=b.getBoundingClientRect(),ms=window.__ms,g=ms.game(),p=g.players[0];
        const hit=[...p.hand,...p.up,...g.pile].filter(c=>{const a=document.querySelector('.card[data-id="'+c.id+'"]').getBoundingClientRect();if(a.left<q.right&&a.right>q.left&&a.top<q.bottom&&a.bottom>q.top) console.log(p.hand.includes(c),a.top,a.bottom,q.bottom);return a.left<q.right&&a.right>q.left&&a.top<q.bottom&&a.bottom>q.top}).length;
        return [q.left,q.right,q.top,hit,document.elementFromPoint(q.x+q.width/2,q.y+q.height/2)?.id]
      });
      console.log(width,mode,r);assert.equal(r[3],0);assert.ok(r[0]>=8&&r[1]<=width-8);if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,width+"-"+mode+".png")})
      if(mode==='mixed')await ev(()=>{const g=window.__ms.game();g.players[0].up[0]=window.oldUp;g.players[0].hand=[];g.burned.splice(-(window.saved.length-1));g.draw=window.saved});
    }
  }
  assert.deepEqual(errors,[]);await browser.close()
})().catch(e=>{console.error(e);process.exit(1)})
