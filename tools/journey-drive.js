// Normal speed cold launch and return visit. Block and report all remote requests.
'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
(async () => {
  const browser = await puppeteer.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',args:['--no-sandbox','--disable-gpu']});
  try {
    const page = await browser.newPage();
    const url = process.env.AUDIT_URL || (process.argv[2] ? require('node:url').pathToFileURL(process.argv[2]).href : 'http://localhost:3000/');
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', r => {
      if (!r.url().startsWith('http') || new URL(r.url()).origin === new URL(url).origin) return r.continue();
      errors.push(new URL(r.url()).pathname);
      return r.abort();
    });
    page.setDefaultTimeout(15000);
    const visible = selector => page.waitForSelector(selector,{visible:true});
    const tap = async selector => { await visible(selector); await page.tap(selector); };
    await page.setViewport({width:393,height:645,hasTouch:true});
    await page.goto(url);
    await page.waitForSelector('#boot',{hidden:true});
    await tap('#firstRandom');
    await visible('#hQuick.primary');
    await tap('#hDaily');
    await visible('#dDeal');
    assert.ok(await page.evaluate(()=>{const r=document.querySelector('.drules');return r.scrollHeight <= r.clientHeight + 1;}),'daily rules fit');
    await tap('#dBack');
    await tap('#hHow');
    await tap('#pmDone');
    await tap('#hPlay');
    await tap('[data-format=house]');
    await tap('#pickRules');
    await tap('#tabGame');
    await tap('#rClose');
    await visible('#hQuick');
    await page.reload();
    await visible('#hPlay');
    await page.waitForSelector('#boot',{hidden:true});
    await tap('#hPlay');
    await tap('#rNew');
    await visible('#bReady');
    await tap('#bReady');
    await page.waitForFunction(()=>window.__ms.game().phase==='play');
    assert.equal(await page.$('#trules'),null);
    assert.deepEqual(errors,[]);
    console.log('PASS cold launch, Daily, primer, setup, reload, deal and lock. No external requests.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
