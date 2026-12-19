'use strict';
// Capacitor stand-in. This checks command delivery, not the physical speaker.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve(process.argv[2] || 'dist/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
    await page.evaluateOnNewDocument(()=>{
      window.__MS_NO_STATS = true;
      window.__MS_TRANSPORT = {uid:null,call:async()=>({status:503})};
      window.audioLog = [];
      window.Capacitor = {isNativePlatform:()=>true,Plugins:{
        App:{addListener:(type,fn)=>{ if(type==='resume') window.resumeGame=fn; }},
        ShipNative:{
          setAudioSession:async()=>audioLog.push('activate'),
          playEffect:async({name})=>audioLog.push(name),
          stopEffects:async()=>audioLog.push('stop')
        }
      }};
    });
    await page.goto(url);
    await page.waitForSelector('#boot',{hidden:true});
    await page.tap('#firstRandom');
    await page.waitForSelector('#hQuick');
    assert.equal(await page.evaluate(()=>localStorage.getItem('ms.backupLaunch')),'first');
    await page.reload();
    await page.waitForSelector('#svBack',{visible:true,timeout:12000});
    await page.waitForSelector('#boot',{hidden:true});
    assert.equal(await page.$eval('#svBack',b=>b.textContent.trim()),'Not now');
    await page.tap('#svBack');
    await page.waitForSelector('#hQuick');
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#hQuick') && !document.querySelector('#boot'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('ms.backupLaunch')),'offered');
    assert.equal(await page.$('#svBack'),null);
    assert.equal(await page.$eval('#hQuick',b=>b.textContent.includes('Quick game')),true);
    await page.tap('#hPlay');
    await page.waitForSelector('#rSnd');
    const events = await page.evaluate(()=>{
      const click = id=>document.getElementById(id).click();
      click('bSet');
      click('testSound');
      click('setSound');
      window.resumeGame();
      if (document.getElementById('testSound')) throw new Error('muted test still present');
      click('setSound');
      window.resumeGame();
      return audioLog;
    });
    assert.deepEqual(events.slice(-6),['activate','play','stop','activate','play','activate']);
    await page.evaluate(()=>{
      localStorage.setItem('ms.backupLaunch','first');
      localStorage.setItem('ms.signinRequest',JSON.stringify({provider:'google',linking:true,verifier:'test',at:Date.now()}));
    });
    await page.goto(url+'?error=access_denied&error_code=identity_already_exists');
    await page.waitForSelector('#svRestore',{visible:true,timeout:10000});
    await page.waitForSelector('#boot',{hidden:true});
    await page.evaluate(()=>{
      window.__MS_TRANSPORT.oauthUrl=async (provider,url,link)=>{window.attempt=[provider,link];return 'https://example.invalid';};
      window.Capacitor.Plugins.Browser={open:async()=>{}};
    });
    await page.tap('#svRestore');
    await page.waitForFunction(()=>window.attempt);
    assert.deepEqual(await page.evaluate(()=>window.attempt),['google',false]);
    await page.evaluateOnNewDocument(()=>{window.__MS_TRANSPORT={uid:'linked',linked:true,account:async()=>({anon:false,providers:['Google']})};});
    await page.reload();
    await page.waitForSelector('#hQuick');
    assert.equal(await page.evaluate(()=>localStorage.getItem('ms.backupLaunch')),'first');
    await page.waitForSelector('#boot',{hidden:true});
    await page.tap('#hProfile');
    await page.waitForSelector('#saveRetry',{visible:true,timeout:5000});
    assert.equal(await page.$('#saveGo2'),null);
    console.log('PASS duplicate Google link offers direct sign-in and returning linked account skips signup');
    assert.deepEqual(errors,[]);
    console.log('PASS optional sign-in on second open, guest dismissal, test sound, mute, unmute and resume');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
