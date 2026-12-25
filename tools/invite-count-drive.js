'use strict';
// Run with CHROME_PATH set. No network or player records.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const esbuild = require('esbuild');
(async () => {
  const result = await esbuild.build({
    entryPoints:['src/ui/friends.js'],bundle:true,write:false,globalName:'friends',
    plugins:[{name:'offline', setup(build) {
      build.onLoad({filter:/feedback\.js$/},()=>({contents:'export const offlineReview = () => true;'}));
    }}]
  });
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',args:['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await page.setOfflineMode(true);
    await page.setViewport({width:320,height:568});
    await page.setContent('<div id="modal"><div id="friendBox"></div><button id="hOnline"><small>Invite</small></button></div>');
    await page.addScriptTag({content:result.outputFiles[0].text});
    await page.evaluate(() => {
      window.__MS_TRANSPORT = {testFriends:true,uid:'tester',call:async()=>({status:200,body:{items:
        [1,60].map(seconds=>({id:String(seconds),name:'Friend',invite:String(seconds),seconds,format:'classic'}))
      }})};
      friends.watchFriends(window.__MS_TRANSPORT,'home');
    });
    const detail = () => page.$eval('#hOnline small',el=>el.textContent);
    assert.equal(await detail(),'2 invitations');
    await page.waitForFunction(()=>document.querySelectorAll('.gameInvite').length===1,{timeout:4000});
    assert.equal(await detail(),'1 invitation');
    await page.evaluate(()=>{
      window.__MS_TRANSPORT.call = async()=>{throw Error('offline');};
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await detail(),'Invite');
    assert.equal(await page.$('.gameInvite'),null);
    await page.evaluate(async()=>{
      document.querySelector('#modal').innerHTML = '<div id="friendBox"></div><div id="newPlayers"></div><div id="friendSummary"></div><div id="friendList"></div>';
      await Promise.resolve();
      window.__MS_TRANSPORT.call = async()=>({status:200,body:{items:[]}});
      friends.watchFriends(window.__MS_TRANSPORT,'online');
    });
    await page.focus('[data-social="look"]');
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.social),'look');
    console.log('Passed invitation count, expiry, offline clearing and focus retention.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
