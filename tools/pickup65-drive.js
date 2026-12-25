// Early taps during a pickup must never play or queue the next card.
'use strict';
const puppeteer = require('puppeteer-core');
const path = require('path');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => { localStorage.clear(); });
  await page.goto((process.env.AUDIT_URL || 'file://' + path.resolve(process.argv[2])));
  const ev = (fn, ...a) => page.evaluate(fn, ...a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (fn, label, n = 600) => { for (let i = 0; i < n; i++) { if (await ev(fn)) return; await wait(25); } throw new Error('timeout: ' + label); };
  const tapCard = id => ev(i => document.querySelector('#cards .card[data-id="' + i + '"]').click(), id);

  await until(() => window.__ms && window.__ms.game(), 'game');
  await ev(() => window.__ms.setSettings({ oneTap: true }));
  // get through the swap and any opening CPU moves to your own go
  await until(() => {
    const g = window.__ms.game(), ui = window.__ms.ui();
    if (ui.intro) return false;
    if (g.phase === 'swap' && !ui.busy) { const b = document.querySelector('#bReady'); if (b) b.click(); return false; }
    return g.phase === 'play' && g.turn === 0 && !ui.busy;
  }, 'your go');
  for (const n of [1,12]) {
    const id=await ev(n=>{
      const ms=window.__ms,g=ms.game();
      g.openingRank=null;g.turn=1;g.draw.push(...g.pile);g.pile=g.draw.splice(0,n);
      g.pile.forEach((c,i)=>{c.rank=i===n-1?'A':'9'});
      g.players[1].hand.forEach(c=>c.rank='3');
      g.players[0].hand.forEach((c,i)=>c.rank=i?'6':'5');
      ms.advance();
      return g.players[0].hand[0].id;
    },n);
    await until(()=>window.__ms.ui().clearing,'CPU gathering');
    const result=await ev(id=>{
      const g=window.__ms.game(),ui=window.__ms.ui();
      const flights=document.getAnimations().filter(a=>a.id==='pickup');
      document.querySelector('#table').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
      document.querySelector('#cards .card[data-id="'+id+'"]').click();
      window.__ms.advance();
      return [g.turn,!!ui.busy,g.pile.length,flights.length];
    },id);
    assert.deepEqual(result,[0,true,0,n]);
    await until(()=>!window.__ms.ui().busy,'last pickup card landed');
    assert.equal(await ev(()=>window.__ms.game().pile.length),0);
    assert.equal(await ev(()=>document.getAnimations().filter(a=>a.id==='pickup' && a.playState==='running').length),0);
    console.log('PASS blocked mid-pickup and resumed after',n,'cards');
  }
  await tapCard(await ev(()=>window.__ms.game().players[0].hand[0].id));
  assert.ok(await ev(()=>window.__ms.game().pile.length));
  assert.deepEqual(errors,[]);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
