'use strict';
// Simulate the hosted security frame and auth endpoints. No live email or accounts.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve('dist-ios/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    for (const signup of [false,true]) {
      const page = await (await browser.createBrowserContext()).newPage();
      const requests = [];
      await page.setViewport({width:signup?320:390,height:signup?568:844,isMobile:true,hasTouch:true});
      await page.setRequestInterception(true);
      page.on('request', req => {
        if (req.url().startsWith('file:')) return req.continue();
        if (req.url()==='https://playshiphead.com/ts') return req.respond({contentType:'text/html',body:
          '<body style="margin:0"><button style="width:300px;height:65px" onclick="parent.postMessage({shTurnstile: &quot;ok&quot;, token: &quot;test&quot;}, &quot;*&quot;)">Test check</button><script>parent.postMessage({shTurnstile:"show"},"*")</script>'});
        return req.abort();
      });
      await page.exposeFunction('recordAuth', (path,token)=>requests.push([path,token]));
      await page.evaluateOnNewDocument(()=>{
        window.fetch=async (url,opts)=>{
          const path=new URL(url,location.href).pathname;
          if (!path.startsWith('/auth/v1/')) return new Response('{}',{status:404});
          await window.recordAuth(path,JSON.parse(opts.body||'{}').gotrue_meta_security?.captcha_token);
          return new Response(JSON.stringify({access_token:'test',refresh_token:'test',user:{id:'guest',is_anonymous:true}}));
        };
      });
      await page.goto(url);
      await page.addStyleTag({content:'*{animation:none!important;transition:none!important}'});
      const wait=s=>page.waitForSelector(s,{visible:true,timeout:8000});
      const tap=async s=>{await wait(s);await page.tap(s);};
      await tap('#firstRandom'); await tap('#hProfile'); await tap(signup?'#saveGo2':'#svExisting');
      await tap('#svMail'); await page.type('#svEmail','test@example.com');
      const frame='.securityCheck[open] iframe';
      await tap('#svSend'); await wait(frame);
      await tap('.securityCheck button');
      await wait('#svSend:enabled');
      assert.match(await page.$eval('#svNote',el=>el.innerText),/cancelled/);
      assert.deepEqual(requests,[]);
      await tap('#svSend'); await wait(frame);
      const rect=await page.$eval(frame,el=>{
        const r=el.getBoundingClientRect(),x=r.left+22,y=r.top+33;
        return {x,y,hit:document.elementFromPoint(x,y)===el};
      });
      assert.ok(rect.hit);
      await page.touchscreen.tap(rect.x,rect.y);
      await wait('#svCode');
      assert.equal(await page.$('.securityCheck'),null);
      assert.deepEqual(requests[0],[signup?'/auth/v1/signup':'/auth/v1/otp','test']);
      if(signup)assert.equal(requests[1][0],'/auth/v1/user');
      console.log(signup?'Sign-up passed':'Sign-in passed');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
