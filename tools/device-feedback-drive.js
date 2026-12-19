'use strict';
// Exercise the real UI against a local page, with the board and all networking isolated.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const reactions = require('../src/reactions');
const url = require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2])).href;

(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH });
  try {
    for (const width of [320, 390, 430]) {
      const page = await (await browser.createBrowserContext()).newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewport({ width, height: width === 320 ? 568 : 844, isMobile: true, hasTouch: true });
      await page.setOfflineMode(true);
      await page.evaluateOnNewDocument(() => {
        window.__MS_FAST = true;
        window.__dailyLog = [];
        window.__fakeBoard = {players:2, rank:2, top:[
          {rank:1, name:'Guest', res:'win', turns:76},
          {rank:2, name:'Sneaky Robin 27', me:true, res:'win', turns:89}
        ]};
      });
      await page.goto(url);
      await page.waitForFunction(() => window.__ms?.game() && document.querySelector('#lblP1'));
      await page.evaluate(() => {
        const m = window.__ms;
        m.setSettings({chat:true});
        for (let i=0; i<100; i++) m.react({type:'play',burned:true, pi:0});
      });
      await page.waitForSelector('.bubble.below',{timeout:5000});
      const bubble = await page.$eval('.bubble.below', el => ({
        message:el.textContent, center:el.offsetLeft, half:el.offsetWidth*.54, width:el.offsetParent.clientWidth
      }));
      assert.ok(reactions.allowed(bubble.message));
      assert.ok(bubble.center >= bubble.half && bubble.center + bubble.half <= bubble.width, JSON.stringify(bubble));
      await page.evaluate(() => {
        const profile = window.__ms.prof();
        profile.name='Matty boom-boom';
        profile.daily[new Date().toISOString().slice(0,10)]={res:'win',turns:89,picked:16};
        document.querySelector('#bDaily').click();
      });
      await page.waitForSelector('#dTop .me',{timeout:5000});
      assert.equal(await page.$eval('#dTop .me b',e=>e.innerText),'Matty boom-boom (you)');
      await page.click('#dailyEditName');
      await page.waitForSelector('#pName',{visible:true,timeout:4000});
      await page.$eval('#pName', el=>{ el.value='New name'; });
      await page.click('#pSave');
      assert.equal(await page.evaluate(()=>window.__ms.prof().name),'New name');
      await page.evaluate(()=>document.querySelector('#bDaily').click());
      await page.waitForSelector('#dTop .me',{timeout:5000});
      assert.equal(await page.$eval('#dTop .me b',e=>e.innerText),'New name (you)');
      assert.equal(await page.evaluate(()=>window.__dailyLog.length),0);
      await page.click('#dailyEditName');
      await page.evaluate(w=>{
        // Disposable offline fixtures only. Never call the live service.
        window.runs=[];
        window.__MS_TRANSPORT={uid:w===320 ? null : 'fixture',localRecords:async(owner,install,boards)=>{
          window.runs.push({owner,install,boards});
          return true;
        },call:async body=>{
          if (body.op!=='delete_me' || body.confirm!=='DELETE') throw Error('Unexpected request');
          if (w===390 && !body.manualApple) return {status:409,body:{apple:'retry'}};
          return {status:200,body:{ok:w===390,apple:'manual'}};
        }};
        document.querySelector('#pDel').click();
        document.querySelector('#dNo').click();
        if(window.runs.length) throw Error('Deleted without confirmation');
        document.querySelector('#pDel').click();
        document.querySelector('#dYes').click();
      },width);
      if(width===390){
        await page.waitForSelector('#dManual');
        assert.ok(await page.evaluate(()=>!!localStorage.getItem('ms.profiles')));
        await page.click('#dManual');
      }
      await page.waitForFunction(()=>document.querySelector('#dDone') || document.querySelector('#dNote')?.textContent.includes('could not be confirmed'));
      assert.equal(await page.evaluate(()=>window.runs.length),width===390?2:1);
      assert.equal(await page.evaluate(()=>window.runs[0].owner),width===320?null:'fixture');
      assert.equal(await page.evaluate(()=>!!localStorage.getItem('ms.profiles')),width===430);
      assert.match(await page.$eval('.sheet',e=>e.innerText),width===320?/No online account was deleted/:width===390?/Stop Using/:/could not be confirmed/);
      assert.deepEqual(errors,[]);
      console.log('PASS',width,'CPU reaction, Daily rename, unchanged score and deletion messaging');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
