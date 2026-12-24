const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--disable-gpu']});
 try {
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:390,height:844});
 await page.goto(pathToFileURL(require('node:path').resolve('dist/index.html')).href);
 await page.waitForSelector('#skipNickname',{timeout:18000});
 await page.evaluate(()=>{document.querySelector('#boot')?.click();document.querySelector('#skipNickname').click()});
 await page.waitForSelector('#hQuick');await page.waitForSelector('#boot',{hidden:true,timeout:12000});
 for(const [width,height] of [[390,844],[320,568],[430,932],[820,1180]]){
 await page.setViewport({width,height});
 await new Promise(r=>setTimeout(r,450));
 const bounds=await page.evaluate(()=>[...document.querySelectorAll('.club button')].filter(x=>x.offsetWidth).map(b=>[b.id,Math.round(b.getBoundingClientRect().bottom),b.scrollWidth-b.clientWidth]));
 const primary=await page.evaluate(()=>[...document.querySelectorAll('.homeBtns button')].map(b=>b.id));
 assert.deepEqual(primary,['hQuick','hDaily','hOnline']);
 assert.equal(await page.$('#hCollection,#hCrews,.club .rankLine'),null);
 assert.doesNotMatch(await page.$eval('.club',el=>el.innerText),/\bXP\b|\bLv\s*\d+|My crews|Collection/i);
 assert.ok(['hProfile',...primary].every(id=>bounds.some(b=>b[0]===id)));
 assert.ok(await page.evaluate(()=>['hProfile','hQuick','hDaily','hOnline'].every(id=>{
  const button=document.getElementById(id),r=button.getBoundingClientRect();
  return r.top>=0 && r.left>=0 && r.right<=innerWidth+1 && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
 })), 'all home routes reachable at '+width);
 console.log(width,bounds);assert.ok(bounds.every(b=>b[1]<=height+1 && b[2]<5));
 }
 page.setDefaultTimeout(7000);
 await page.click('#hProfile');
 await page.waitForSelector('#pCollection',{visible:true});
 await page.click('#pCollection');
 await page.waitForSelector('#collectionItems');
 await page.click('#pClose');
 await page.waitForSelector('#pCollection',{visible:true});
 await page.click('#modal details:has(#pCrews) summary');
 await page.click('#pCrews');
 await page.waitForSelector('#crewRoot');
 await page.click('[data-crew="back"]');
 await page.waitForSelector('#pCollection',{visible:true});
 await page.click('#pClose');
 await page.waitForSelector('#hQuick',{visible:true});
 console.log('PASS profile-only collection and crew paths');
 await page.evaluate(()=>{
 const add=type=>{const d=document.createElement('div');d.className='card at-rest qa '+(type==='transparent'?'ghosting on-pile':'');d.innerHTML='<div class="inner"><div class="front"><div class="rsym '+type+'"><svg><path/><path/></svg></div></div></div>';document.querySelector('#table').appendChild(d)};
 add('skip');add('burn');add('transparent');setTimeout(()=>add('skip'),220);setTimeout(()=>add('skip'),430);
 });
 await new Promise(r=>setTimeout(r,900));
 const data=await page.evaluate(()=>{
  const runs=[...document.querySelectorAll('.qa .rsym')].map(x=>x.getAnimations().find(a=>a.animationName==='badge-drift')?.startTime);
  const flame=document.querySelector('.qa .burn svg').getAnimations()[0];
  const ghost=document.querySelector('.qa.ghosting .front'),a=ghost.getAnimations()[0];
  function sample(el,anim,ms,prop){anim.pause();anim.currentTime=ms;return getComputedStyle(el)[prop]}
  return {runs,wave:[0,750].map(t=>sample(flame.effect.target,flame,t,'transform')),fade:[0,2200,4000].map(t=>sample(ghost,a,t,'opacity'))};
 });
 console.log(data);assert.equal(data.runs.length,5);assert.ok(data.runs.every(x=>Number.isFinite(x)&&Math.abs((x-data.runs[0])%3000)<2));
 assert.notEqual(...data.wave);assert.deepEqual(data.fade,['1','0','1']);assert.deepEqual(errors,[]);
 await page.click('#hQuick');await page.click('#qFormat [data-value="extreme"]');await page.click('#qDeal');
 await page.waitForFunction(()=>!window.__ms.ui().busy,{timeout:12000});
 await page.evaluate(()=>{const g=window.__ms.game();g.phase='over';g.finished=[0,1];g.players[0].out=true;window.__ms.advance()});
 await page.waitForSelector('#toResults');
 await page.waitForFunction(()=>document.querySelector('#endHonours')?.innerText.includes('XP'));
 assert.equal(await page.$('#again'),null);
 await page.waitForSelector('#again',{timeout:6500});
 await new Promise(r=>setTimeout(r,1200));
 assert.ok(await page.$('#again'));
 assert.deepEqual(errors,[]);console.log('PASS awards, timed reveal and persistent results');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
