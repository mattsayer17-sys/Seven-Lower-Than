'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(path.resolve(process.argv[2] || 'dist/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    for (const win of [true,false]) {
      const page = await browser.newPage(), errors = [];
      page.on('console',m=>{if(m.text().startsWith('clip-test') || m.text().startsWith('Replay'))console.log(m.text());});
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
      await page.evaluateOnNewDocument(() => {
        window.__MS_FAST = window.__MS_NO_STATS = true;
        window.__MS_TRANSPORT = {uid:null,call:async()=>({status:503})};
        window.labels = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(...args) {
          if (this.canvas.width === 720) { if (args[0]==='S H I P H E A D') window.frameNo = (window.frameNo || 0)+1; window.labels.push([args[0],(window.frameNo-1)*1000/24]); }
          return original.apply(this,args);
        };
        Object.defineProperties(navigator,{
          canShare:{value:()=>true},
          share:{value:async ({files})=>{ window.sent = files[0]; }}
        });
      });
      await page.setRequestInterception(true);
      page.on('request',r=>{
        const name = new URL(r.url()).pathname.slice(1);
        if (r.isNavigationRequest()) return r.respond({contentType:'text/html',body:fs.readFileSync(new URL(url))});
        if (['deck.webp','felt.webp'].includes(name)) return r.respond({contentType:'image/webp',body:fs.readFileSync(new URL(name,url))});
        return r.respond({status:404});
      });
      await page.goto('http://localhost/');
      await page.waitForFunction(()=>window.__ms && !__ms.ui().busy && !__ms.ui().intro);
      const swap = await page.evaluate(() => {
        const p = __ms.game().players[0], u = p.up[0], h = p.hand[0];
        const tap = c => document.querySelector('.card[data-id="'+c.id+'"]').click();
        tap(u);
        const sel = __ms.ui().swapSel === u.id;
        tap(u);
        const clear = __ms.ui().swapSel === null;
        tap(u); tap(h);
        const reverse = p.up.includes(h) && p.hand.includes(u);
        tap(u); tap(h);
        return [sel,clear,reverse,p.up.includes(u) && p.hand.includes(h)];
      });
      assert.deepEqual(swap,[true,true,true,true]);
      await page.evaluate(win => {
        const g = __ms.game(), pi = win ? 0 : 1, p = g.players[pi];
        const q = g.players[1-pi];
        const all = [...g.draw,...g.players.flatMap(player=>[...player.hand,...player.down,...player.up])];
        const take = id => all.splice(all.findIndex(c=>c.id===id),1)[0];
        const flip = take(51);
        Object.assign(__ms.ui(),{swapSel:null,sel:[],busy:false,locked:false});
        flip._slot=1;
        Object.assign(g,{phase:'play',turn:1-pi,turns:60,online:true,seats:['local-a','local-b'],
          openingRank:null,pile:[42,6,45,7,39].map(take),draw:[],follow:null});
        g.meta.online = true;
        Object.assign(p,{hand:[],up:[],down:[flip]});
        Object.assign(q,{hand:[35,24,38].map(take),up:[23,34,13].map(take),down:all.splice(0,3)});
        q.up.forEach((c,i)=>c._uslot=i);
        q.down.forEach((c,i)=>c._slot=i);
        g.burned=all;
        __ms.render();
        if(!window.Shed.play(g,1-pi,[38]).event) throw Error('Lead failed');
        __ms.render();
        if (win) document.querySelector('.card[data-id="'+flip.id+'"]').click();
        else __ms.advance();
      },win);
      await page.waitForSelector('.clip button',{visible:true,timeout:8000}).catch(async e=>{
        console.log(errors,await page.evaluate(()=>[__ms.game().phase,__ms.game().turn,__ms.game().lastEvent,document.body.innerText.slice(-320)]));
        throw e;
      });
      await page.click('.clip button');
      await page.waitForFunction(()=>!document.querySelector('.clip button')?.disabled,{timeout:90000});
      assert.ok(await page.$('.clip video'),await page.$eval('.clip',e=>e.innerText));
      await page.click('.clip button');
      await page.waitForFunction(()=>window.sent?.size>0);
      const result = await page.evaluate(async win => {
        const v = document.querySelector('.clip video');
        v.currentTime=0; await v.play();
        await new Promise((resolve,reject) => {v.onended = resolve; v.onerror = reject; setTimeout(()=>reject(new Error('playback timeout')),24000);});
        const first = window.labels[0][1], seen = value => window.labels.find(([label])=>label===value)?.[1]-first;
        return {format:sent.type, size:sent.size, width:v.videoWidth, height:v.videoHeight,
          correct:seen(win?'Your last blind card':'Their last blind card') >= 940,
          win:seen('YOU WIN'),lose:seen('YOU LOSE'), end:v.currentTime};
      },win);
      console.log(result);
      assert.ok(result.correct);
      assert.equal(result.width,720);
      assert.equal(result.height,1280);
      assert.ok(result[win?'win':'lose'] >= 5750 && !result[win?'lose':'win']);
      assert.ok(result.end > 7.3 && result.end < 9.5);
      assert.deepEqual(errors,[]);
      if (process.env.SHOTS) {
        const bytes = await page.evaluate(()=>new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(sent);}));
        const ext = result.format.includes('mp4')?'mp4':'webm';
        fs.writeFileSync(path.join(process.env.SHOTS,(win?'Tali-Shiphead-table':'Matt-Shiphead-table')+'.'+ext),Buffer.from(bytes,'base64'));
        await page.$eval('video',v=>{ v.controls=false; });
        await (await page.$('video')).screenshot({path:path.join(process.env.SHOTS,(win?'Tali-Shiphead-table':'Matt-Shiphead-table')+'.png')});
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
