const puppeteer=require('puppeteer-core'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--disable-gpu']});
 try {
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setViewport({width:390,height:844});
 await page.goto(pathToFileURL(require('node:path').resolve('dist/index.html')).href);
 await page.waitForSelector('#skipNickname',{timeout:18000});
 await page.evaluate(()=>{document.querySelector('#boot')?.click();document.querySelector('#skipNickname').click()});
 await page.waitForSelector('#hQuick');await page.waitForSelector('#boot',{hidden:true,timeout:12000});
 await page.click('#hQuick');await page.waitForSelector('#qDeal');await page.click('#qDeal');
 await page.waitForFunction(()=>window.__ms?.game() && !window.__ms.ui().busy,{timeout:16000});
 await page.evaluate(()=>document.querySelector('#trOk')?.click());
 await page.waitForSelector('#bReady');await page.click('#bReady');
 for(const [width,height] of [[390,844],[320,568],[820,1180]]){
 await page.setViewport({width,height});
 await new Promise(r=>setTimeout(r,1500));
 await page.screenshot({path:'../table66-'+width+'.png'});
 console.log(width,await page.evaluate(()=>[getComputedStyle(document.querySelector('#wm')).opacity,document.querySelector('#wm').getBoundingClientRect().y]));
 }
 await page.setViewport({width:390,height:844});
 await page.waitForFunction(()=>!window.__ms.ui().busy);
 await page.evaluate(()=>{const g=window.__ms.game();g.phase='over';g.finished=[0,1];g.players[0].out=true;window.__ms.advance()});
 await page.waitForSelector('.tableWin');
 assert.equal(await page.$$eval('.tableWin i',els=>els.length),56);
 await new Promise(r=>setTimeout(r,520));
 await page.screenshot({path:'../win66.png'});
 await page.waitForSelector('#soloAgain');
 await new Promise(r=>setTimeout(r,5600)); assert.ok(await page.$('.tableWin'));
 await page.click('#soloAgain');
 await page.waitForFunction(()=>window.__ms.game()?.phase==='swap' && document.querySelector('#modal').classList.contains('hidden'));
 assert.deepEqual(errors,[]);
 console.log('PASS table win and solo replay');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
