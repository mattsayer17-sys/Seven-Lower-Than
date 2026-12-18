'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const url = require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2])).href;

(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    for (const [width,height] of [[390,844],[320,568],[430,932],[1032,1376]]) {
      const page = await (await browser.createBrowserContext()).newPage();
      await page.setViewport({width,height,isMobile:true,hasTouch:true});
      await page.setOfflineMode(true);
      await page.evaluateOnNewDocument(()=>{window.__MS_FAST=true;});
      await page.goto(url);
      await page.waitForSelector('#trX',{visible:true});
      await page.tap('#trX');
      await page.waitForFunction(()=>!window.__ms.ui().busy && !document.querySelector('#trules'));
      const nine = await page.evaluate(()=>{
        const m=window.__ms, g=m.game(), u=m.ui();
        m.setSettings({oneTap:false, ruleHints:true});
        Object.assign(g,{phase:'play',turn:0,openingRank:null,follow:null});
        g.players[1].human=true; // hold the other seat so it cannot burn or take the 9 before the assertion
        g.rules.ranks['8'].effect='skip';
        Object.assign(u,{intro:false,busy:false,locked:false,sel:[]});
        const [eight,two,card]=g.players[0].hand;
        eight.rank='8';two.rank='2';card.rank='9';
        g.draw.at(-1).rank='7';
        const top=g.draw.shift();
        top.rank='6';g.pile=[top];
        m.render();
        u.sel=[eight.id];m.render();
        document.querySelector('#bPlay').click();
        return card.id;
      });
      await page.waitForFunction(()=>document.querySelector('#rhint.go') && !window.__ms.ui().busy,{timeout:4000});
      await page.$eval('#rhint',h=>h.getAnimations().forEach(a=>{a.pause();a.currentTime=550;}));
      assert.ok(await page.$eval('#rhint',h=>h.offsetWidth && +getComputedStyle(h).opacity>0));
      await page.$eval('#cards .card[data-id="'+nine+'"]',el=>el.click());
      await page.waitForSelector('#bPlay:not(.hidden)',{timeout:2000});
      assert.equal(await page.$eval('#bPlay',b=>b.textContent),'Play 9');
      assert.ok(await page.evaluate(()=>{
        const hint=document.querySelector('#rhint');
        return !hint || !hint.offsetWidth || +getComputedStyle(hint).opacity===0;
      }), 'Skip hint covers Play 9');
      await page.tap('#bPlay');
      await page.waitForFunction(id=>window.__ms.game().pile.some(c=>c.id===id),{},nine);
      console.log('PASS',width,height,'Skip hint, clear Play 9 button, successful tap');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
