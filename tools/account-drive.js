'use strict';
// Exercise the visible account paths without sending mail or using real passwords.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve('dist-ios/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({ executablePath:process.env.CHROME_PATH, args:['--no-sandbox'] });
  try {
    for (const mode of ['create','reset','login']) {
      const page = await (await browser.createBrowserContext()).newPage();
      await page.setRequestInterception(true);
      page.on('request',req=>/^https?:/.test(req.url()) ? req.abort() : req.continue());
      const errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      await page.setViewport(mode==='login' ? {width:390,height:844,hasTouch:true,isMobile:true} : {width:320,height:568,hasTouch:true});
      await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
      await page.evaluateOnNewDocument(()=>{
        window.ops=[];
        window.__MS_TRANSPORT={uid:'player',account:async()=>({anon:false,email:'a@example.com',providers:['Email code']}),
          addEmail:async()=>({ok:true}),sendSignIn:async()=>({ok:true}),
          verifyCode:async(_,code,type)=>{window.ops.push(type);return {ok:code==='12345678'};},
          setPassword:async(p,id)=>{
            window.ops.push('set');
            if(p==='rejected-example')return {ok:false,error:'Could not save this password. Try a longer, unique password or request a new code.'};
            return {ok:id==='player' && p.length>=10};
          },
          passwordSignIn:async(email,p)=>{window.ops.push('login');return {ok:email==='a@example.com' && p.length>=10};},
          call:async b=>({status:200,body:{ok:true,save:null,at:'2026-12-17T10:00:00Z'}}),
          signOutHere:async()=>true,
          finishes:async offset=>Array.from({length:offset?2:100},(_,i)=>({code:'T'+(i+offset),place:i%3+1,players:3,finished_at:'2026-12-17T10:00:00Z'}))
        };
      });
      await page.goto(url);
      await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
      const wait=s=>page.waitForSelector(s,{visible:true,timeout:5000});
      const tap=async s=>{await wait(s);await page.tap(s)};
      const type=async(s,v)=>{await wait(s);await page.type(s,v)};
      await tap('#firstRandom');
      await wait('#hProfile');
      const bounds=await page.$$eval('.club button',all=>all.filter(el=>{
        const r=el.getBoundingClientRect();return r.top<0||r.left<0||r.right>innerWidth+1||r.bottom>innerHeight+1;
      }).map(el=>el.id));
      assert.deepEqual(bounds,[]);
      if(process.env.SHOTS && mode==='create')await page.screenshot({path:process.env.SHOTS+'/account-home.png'});
      await tap('#hProfile');
      assert.equal(await page.$('#signOutHere'),null);
      await tap(mode==='create'?'#saveGo2':'#svExisting');await tap('#svPassword');
      if(mode!=='create')await type('#passEmail','a@example.com');
      if(mode==='reset')await tap('#passForgot');
      if(mode!=='login'){
        if(mode==='create')await type('#svEmail','a@example.com');
        assert.equal(await page.$eval('#svEmail',e=>e.value),'a@example.com');
        await tap('#svSend');await wait('#svCode');
        const copy=await page.$eval('.sheet',el=>el.innerText);
        assert.match(copy,/noreply@playshiphead\.com/);
        assert.doesNotMatch(copy,/supabase/i);
        await type('#svCode','12345678');await tap('#svSend');
        await type('#passEntry','rejected-example');await type('#passConfirm','rejected-example');
        await tap('#passSubmit');
        await page.waitForFunction(()=>document.querySelector('#passNote')?.textContent.includes('unique password'),{timeout:5000});
        assert.ok(await page.$eval('#passSubmit',el=>!el.disabled));
        await page.$eval('#passForm',form=>form.reset());
        await type('#passConfirm','example-1234');
      }
      await type('#passEntry','example-1234');await tap('#passSubmit');
      if(mode!=='login')await tap('#svDone');
      await tap('#svDone');
      assert.deepEqual(await page.evaluate(()=>window.ops),mode==='login'?['login']:[mode==='reset'?'email':'email_change','set','set']);
      await wait('#saveCard #signOutHere');
      assert.match(await page.$eval('#saveWho',n=>n.textContent),/a@example.com/);
      if(mode==='login'){
        await page.evaluate(()=>{
          window.__MS_TRANSPORT.account=async()=>({anon:false,email:'example@example.com',providers:['Email code','Google']});
          const g=__ms.game();g.meta.lobby=false;g.phase='play';
        });
        await tap('#signOutHere');await tap('#outBack');
        await wait('#saveCard #signOutHere');
        assert.ok(await page.evaluate(()=>!__ms.game().meta.lobby));
        if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/sign-out.png'});
        await tap('#signOutHere');await tap('#outLeave');await wait('#outConfirm');
        assert.ok(await page.evaluate(()=>__ms.game().meta.lobby));
        await page.evaluate(()=>{
          const t=window.__MS_TRANSPORT;
          t.normalCall=t.call;
          t.call=async()=>({status:503});
          t.account=async()=>{throw Error('offline')};
          t.signOutHere=async()=>{window.logoutCalled=true;return true};
          localStorage.setItem('ms.dailyResume.test','example');
        });
        await tap('#outBack');await tap('#signOutHere');
        assert.match(await page.$eval('.sheet',el=>el.innerText),/unfinished Daily Deal/);
        await tap('#outConfirm');
        await page.waitForFunction(()=>document.querySelector('#outNote')?.textContent.includes('still here'));
        assert.ok(await page.evaluate(()=>!window.logoutCalled && localStorage.getItem('ms.dailyResume.test')==='example'));
        await tap('#outBack');await wait('#saveCard #signOutHere');
        await page.evaluate(()=>{const t=window.__MS_TRANSPORT;t.call=t.normalCall;});
        await tap('#saveRetry');await wait('#saveCard #signOutHere');
      }
      await tap('#gamesOpen');await wait('.gameRow');
      for(let i=0;i<5;i++)await tap('#gamesMore');
      assert.equal(await page.$$eval('.gameRow',all=>all.length),102);
      await tap('#gamesBack');await tap('#signOutHere');await tap('#outConfirm');await page.waitForFunction(()=>localStorage.getItem('ms.signedOutHere')==='1' &&
        !localStorage.getItem('ms.online.session') && !localStorage.getItem('ms.dailyResume.test') &&
        document.querySelector('#hProfile, #skipNickname'));
      assert.deepEqual(errors,[]);
      console.log('PASS',mode,'account, paginated history, sign out');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
