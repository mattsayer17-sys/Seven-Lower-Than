'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(path.resolve(process.argv[2] || 'dist/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const long=!!process.env.LONG_REPLAY;
    for (const win of long?[true]:process.env.RECORDER?[false]:[true,false]) {
      const page = await browser.newPage(), errors = [];
      page.on('console',m=>{if(m.text().startsWith('clip-test') || m.text().startsWith('Replay'))console.log(m.text());});
      page.on('pageerror', e => errors.push(e.message));
      await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
      await page.evaluateOnNewDocument(recorder => {
        if(recorder) window.VideoEncoder=undefined;
        window.__MS_FAST = window.__MS_NO_STATS = true;
        window.__MS_TRANSPORT = {uid:null,call:async()=>({status:503})};
        window.labels = [];
        const original = CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText = function(...args) {
          if (this.canvas.width === 780 && !this.canvas.isConnected) {
            if(args[0]==='You') window.frameNo = (window.frameNo || 0)+1;
            window.labels.push([args[0],(window.frameNo-1)*1000/30]);
          }
          return original.apply(this,args);
        };
        Object.defineProperties(navigator,{
          canShare:{value:()=>true},
          share:{value:async ({files})=>{ window.sent = files[0]; }}
        });
      },!!process.env.RECORDER);
      await page.setRequestInterception(true);
      page.on('request',r=>{
        const name = new URL(r.url()).pathname.slice(1);
        if (r.isNavigationRequest()) return r.respond({contentType:'text/html',body:fs.readFileSync(new URL(url))});
        if (/^sfx\/\w+\.mp3$/.test(name)) return r.respond({contentType:'audio/mpeg',body:fs.readFileSync(new URL(name,url))});
        if (['deck.webp','felt.webp','replay-header.webp'].includes(name)) return r.respond({contentType:'image/webp',body:fs.readFileSync(new URL(name,url))});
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
      await page.evaluate(({win,long}) => {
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
        g.replayName='Old nickname';
        __ms.prof().name=win?'Teeta':'Matt boom';
        g.players[1].name=win?'Matt boom':'Teeta';
        __ms.setSettings({sound:true});
        const run=long ? [[8],[19,32],[21],[47]] : [];
        Object.assign(p,{hand:run.flat().map(take),up:[],down:[flip]});
        Object.assign(q,{hand:[35,24,38].map(take),up:[23,34,13].map(take),down:[9,17,11].map(take)});
        q.up.forEach((c,i)=>c._uslot=i);
        q.down.forEach((c,i)=>c._slot=i);
        g.burned=all;
        __ms.render();
        if(!window.Shed.play(g,1-pi,[38]).event) throw Error('Lead failed');
        __ms.render();
        for (const ids of run) {
          if(!Shed.play(g,pi,ids).ok) throw Error('Run failed '+ids);
          __ms.render();
        }
        if (win) document.querySelector('.card[data-id="'+flip.id+'"]').click();
        else __ms.advance();
      },{win,long});
      await page.waitForSelector('.clip button',{visible:true,timeout:8000}).catch(async e=>{
        console.log(errors,await page.evaluate(()=>[__ms.game().phase,__ms.game().turn,__ms.game().lastEvent,document.body.innerText.slice(-320)]));
        throw e;
      });

      await page.tap('.clip button');
      const bounds=await page.$eval('.replayPlayer',d=>[d.open,d.clientWidth,d.clientHeight,d.querySelector('canvas').clientHeight]);
      assert.deepEqual(bounds,[true,390,844,844]);
      await page.waitForSelector('.replayPlayer.playing',{timeout:10000});
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,win?'win-phone.png':'loss-phone.png')});
      await page.waitForFunction(()=>!document.querySelector('.replayPlayer .send')?.disabled,{timeout:90000});
      await page.waitForSelector('.replayPlayer:not(.playing) .again',{visible:true,timeout:30000});
      assert.ok(await page.$eval('.replayPlayer .send',e=>/Share|Save/.test(e.textContent)));
      if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,win?'win-end.png':'loss-end.png')});
      await page.tap('.replayPlayer .send');
      await page.waitForFunction(()=>window.sent?.size>0);
      const result=await page.evaluate(async()=>{
        const v=document.createElement('video');
        v.src=URL.createObjectURL(sent);
        v.muted=true;
        await v.play();
        await new Promise((resolve,reject)=>{v.onended=resolve;v.onerror=reject;setTimeout(()=>reject(Error('timeout')),45000);});
        const seen=value=>window.labels.find(([label])=>label===value)?.[1];
        return {format:sent.type,size:sent.size,width:v.videoWidth,height:v.videoHeight,
          win:seen('WINS'),lose:seen('LOSES'),name:seen(__ms.prof().name),old:seen('Old nickname'),
          lead:window.labels.find(([label])=>label.includes('played A'))?.[1],
          land:window.labels.find(([label])=>label.includes('flipped A'))?.[1],end:v.currentTime};
      });
      console.log(result);
      assert.equal(result.width,780);
      assert.equal(result.height,1688);
      assert.ok(result.name>0);
      assert.equal(result.old,undefined);
      assert.equal(result[win?'win':'lose'],result.name);
      assert.equal(result[win?'lose':'win'],undefined);
      const extra=long?5.2:0;
      assert.ok(result.end>12.7+extra && result.end<13.5+extra);
      if(!process.env.RECORDER){
        assert.equal(result.lead,2000);
        assert.ok(Math.abs(result.land-7750-extra*1000)<34);
        assert.ok(Math.abs(result.name-result.land-2000)<34);
      }
      await page.tap('.replayPlayer .again');
      await page.waitForSelector('.replayPlayer.playing');
      await page.tap('.replayPlayer canvas');
      await page.waitForSelector('.replayPlayer:not(.playing)');
      await page.tap('.replayClose');
      assert.equal(await page.$('.replayPlayer'),null);
      assert.ok(await page.$('.clip button'));
      assert.deepEqual(errors,[]);
      if (process.env.SHOTS) {
        const bytes = await page.evaluate(()=>new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(sent);}));
        const ext = result.format.includes('mp4')?'mp4':'webm';
        fs.writeFileSync(path.join(process.env.SHOTS,(long?'multi-play':win?'Tali-Shiphead-table':'Matt-Shiphead-table')+'.'+ext),Buffer.from(bytes,'base64'));

      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
