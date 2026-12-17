'use strict';
// Export the game's own deck and felt for offline video composition. Run after build:min.
const puppeteer = require('puppeteer-core');
const url = require('node:url').pathToFileURL(require('node:path').resolve('dist/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH});
  try {
    const page = await browser.newPage();
    await page.setViewport({width:390,height:844,deviceScaleFactor:2});
    await page.evaluateOnNewDocument(()=>{ window.__MS_FAST = window.__MS_NO_STATS = true; });
    await page.goto(url);
    await page.waitForFunction(()=>window.__ms && !__ms.ui().busy && !__ms.ui().intro);
    await page.evaluate(()=>document.querySelector('#modal').classList.add('hidden'));
    await (await page.$('header')).screenshot({path:'public/replay-header.webp',quality:98});
    if (process.argv.includes('--header')) return;
    await page.evaluate(()=>{
      const table = document.querySelector('#table'), g = __ms.game();
      const deck = [...g.draw,...g.players.flatMap(p=>[...p.hand,...p.up,...p.down])];
      const div = document.createElement('div');
      deck.sort((a,b)=>a.id-b.id);
      for (const c of [...deck,null]) {
        const node = table.querySelector('.card[data-id="'+(c?.id ?? 0)+'"] '+(c?'.front':'.back')).cloneNode(true);
        node.querySelector('.rsym')?.remove();
        node.style.cssText = 'position:relative;transform:none;box-shadow:none;width:240px;height:336px;visibility:visible';
        div.append(node);
      }
      div.style.cssText='display:grid;grid-template-columns:repeat(8,240px);--cw:240px;position:fixed;inset:0;align-content:start;z-index:99999;background:#fff';
      div.style.setProperty('--backimg',getComputedStyle(table).getPropertyValue('--backimg'));
      div.id='atlas';
      document.body.append(div);
      table.replaceChildren();
      table.style.cssText='position:fixed;inset:0;z-index:99998;margin:0;transition:none';
    });
    await page.evaluate(()=>{
      const tile=document.createElement('div');
      tile.innerHTML=__ms.displayCard('Joker','X');
      const face=tile.firstElementChild;
      face.style.cssText='position:relative;transform:none;box-shadow:none;width:240px;height:336px;visibility:visible';
      document.querySelector('#atlas').append(face);
    });
    await page.setViewport({width:1920,height:2352});
    await page.screenshot({path:'public/deck.webp',quality:94});
    await page.setViewport({width:720,height:1280});
    await page.evaluate(()=>document.querySelector('#atlas').remove());
    await page.screenshot({path:'public/felt.webp',quality:92});
  } finally { await browser.close(); }
})();
