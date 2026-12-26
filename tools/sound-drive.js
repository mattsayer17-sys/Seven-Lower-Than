'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const out = process.env.SHOTS || '../evidence';
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.setViewport({width:390,height:844,hasTouch:true});
    await page.setRequestInterception(true);
    page.on('request',r=>{
      const audio=/^http:\/\/localhost\/sfx\/([a-z]+\.mp3)$/.exec(r.url());
      if(audio) return r.respond({contentType:'audio/mpeg',body:fs.readFileSync('dist-ios/sfx/'+audio[1])});
      return r.respond(r.isNavigationRequest()?{contentType:'text/html',body:fs.readFileSync('dist-ios/index.html')}:{status:204});
    });
    await page.evaluateOnNewDocument(()=>{
      window.__MS_NO_STATS=true;
      window.decoded=[];
      window.mixes=[];
      const connect=AudioNode.prototype.connect, disconnect=AudioNode.prototype.disconnect;
      AudioNode.prototype.connect=function(dest,...args){
        if(dest===this.context.destination) window.mixes.push({node:this,gain:this.gain.value,live:true});
        return connect.call(this,dest,...args);
      };
      AudioNode.prototype.disconnect=function(...args){
        const mix=window.mixes.find(m=>m.node===this);
        if(mix) mix.live=false;
        return disconnect.apply(this,args);
      };
      const decode=AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData=function(data,ok,fail){
        return decode.call(this,data,buf=>{
          const samples=buf.getChannelData(0);
          let peak=0;
          for(const n of samples) peak=Math.max(peak,Math.abs(n));
          window.decoded.push([buf.duration,peak]);
          ok(buf);
        },fail);
      };
    });
    await page.goto('http://localhost/');
    await page.waitForSelector('#boot',{hidden:true});
    const shot=async name=>{
      await new Promise(r=>setTimeout(r,400));
      await page.screenshot({path:out+'/'+name+'.png'});
    };
    await page.waitForSelector('#skipNickname, #hPlay',{visible:true});
    if(await page.$('#skipNickname')) await page.tap('#skipNickname');
    await page.waitForSelector('#hPlay',{visible:true});
    await page.tap('#hPlay');
    await shot('setup');
    await page.tap('[data-m="online"]');
    await shot('setup-online');
    await page.tap('[data-m="cpu"]');
    await page.tap('#tabRules');
    await page.$eval('#fixedRules',el=>el.scrollIntoView({block:'center'}));
    await shot('fixed-rules');
    await page.tap('#tabGame');
    await page.tap('#rNew');
    await page.waitForSelector('#trOk',{visible:true});
    await page.tap('#trOk');
    await page.waitForFunction(()=>window.decoded.length===10,{timeout:10000});
    const decoded=await page.evaluate(()=>window.decoded);
    assert.ok(decoded.every(([duration,peak])=>duration>0 && peak>.001));
    console.log('PASS 10 recorded effects decoded and non-silent',decoded);
    const mixState=()=>page.evaluate(()=>window.mixes.map(m=>[m.gain,m.live]));
    const gain=(await mixState())[0][0];
    assert.ok(gain>0 && decoded.every(([,peak])=>peak*gain<1));
    console.log('PASS peak of loudest isolated sample after gain',Math.max(...decoded.map(([,peak])=>peak))*gain);
    const click=sel=>page.$eval(sel,el=>el.click());
    const settle=()=>new Promise(r=>setTimeout(r,500));
    const deal=async()=>{
      await click('#rNew');
      await page.waitForSelector('#bReady',{visible:true,timeout:10000});
      if (await page.$('#trOk')) await click('#trOk');
      await settle();
    };
    await settle();
    await click('#bNew');
    await click('#tabLook');
    await click('#rSnd');
    await settle();
    assert.deepEqual(await mixState(),[[gain,false]]);
    await deal();
    assert.deepEqual(await mixState(),[[gain,false]]);
    await click('#bNew');
    await click('#rSnd');
    await deal();
    assert.deepEqual(await mixState(),[[gain,false],[gain,true]]);
    const cover=await browser.newPage();
    await cover.bringToFront();
    await page.waitForFunction(()=>document.hidden,{polling:100,timeout:5000});
    await settle();
    await page.bringToFront();
    await cover.close();
    await settle();
    assert.deepEqual((await mixState()).slice(0,2),[[gain,false],[gain,false]]);
    await click('#bNew');
    await deal();
    assert.deepEqual((await mixState()).at(-1),[gain,true]);
    console.log('PASS mute, silent deal, unmute, background disconnect, foreground deal',await mixState());
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
