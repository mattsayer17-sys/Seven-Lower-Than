// Drive the real home button and touch targets through the final blind flip.
'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const file = require('path').resolve(process.argv[2] || 'dist/index.html');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(90000);
  try {
    await page.setViewport({width: Number(process.env.WIDTH || 390), height: Number(process.env.HEIGHT || 844), hasTouch: true});
    if (process.env.QUICK) await page.evaluateOnNewDocument(() => { window.__MS_FAST = true; window.__MS_WELCOME = true; });
    page.on('console', m => { if (m.type() === 'error') console.error(m.text()); });
    await page.goto(process.env.AUDIT_URL || 'file://' + file);
    if (process.env.QUICK) await page.addStyleTag({content:'.card,.inner{transition:none!important}'});
    await page.waitForSelector('#hLearn', {visible:true});
    await page.waitForSelector('#boot',{hidden:true});
    await page.tap('#hLearn');
    const caption = async text => {
      await page.waitForFunction(t => document.querySelector('#capT').innerText.includes(t), {}, text);
      console.log('Reached', text);
    };
    await caption('Your nine cards');
    assert.equal(await page.$$eval('.swap-open', cards => cards.length), 3);
    await page.tap('#capPause');
    await new Promise(r => setTimeout(r, 800));
    assert.equal(await page.$eval('#capPause',el=>el.textContent), 'Resume');
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/start.png'});
    await page.tap('#capPause');
    for (const [title, from, to] of [['Save your best cards','10','3'],['Keep the King','A','4']]) {
      await caption(title);
      const pair = await page.evaluate(() => {
        const p = window.__ms.game().players[0], t = window.__ms.tour().exchange;
        return [p.hand.find(c=>c.id===t.id).rank,p.up.find(c=>c.id===t.dest).rank,!!document.querySelector('#swapCue').offsetWidth];
      });
      assert.deepEqual(pair,[from,to,true]);
    }
    await caption('Lock in');
    assert.deepEqual(await page.evaluate(()=>window.__ms.game().players[0].up.map(c=>c.rank)), ['10','A','K']);
    await caption('Locked in');
    assert.equal(await page.$$eval('.swap-locked', cards => cards.length), 3);
    assert.equal(await page.$eval('#swapCue', el => el.hidden), true);
    const step = async (prompt, code) => {
      console.log(prompt, code);
      await page.waitForFunction(t => document.querySelector('#capT').innerText.includes(t), {}, prompt);
      if (process.env.SHOTS && !['3 of 5','4 of 5'].includes(prompt)) await page.screenshot({path:process.env.SHOTS + '/' + prompt + '.png'});
      const state = await page.evaluate(code => {
        const g = window.__ms.game(), me = g.players[0];
        const cards = [...g.draw,...g.pile,...g.burned,...g.players.flatMap(p => [...p.hand,...p.up,...p.down])];
        const target = code === '*' ? me.hand[0] : [...me.hand,...me.up].find(c=>c.rank+c.suit===code);
        const sel = target ? '.card[data-id="'+target.id+'"]' : code;
        const slots = row => new Set(row.map(c => Math.round(document.querySelector('.card[data-id="'+c.id+'"]').getBoundingClientRect().left/20))).size;
        return {sel, hand:me.hand.map(c=>c.rank).sort(), top:g.pile.at(-1)?.rank, count:cards.length, unique:new Set(cards.map(c=>c.id)).size, pile:g.pile.length, turn:g.turn, burned:g.burned.length,
          valid:g.players.every(p=>p.hand.length>=3 && p.up.length===3 && p.down.length===3), slots:[slots(me.down),slots(me.up)]};
      },code);
      if (code === '10H') {
        assert.equal(state.top,'9');
        assert.deepEqual(state.hand,['10','3','4']);
      }
      assert.equal(state.count,52);
      assert.equal(state.unique,52);
      assert.ok(state.valid);
      if(prompt==='Your turn again') {
        assert.equal(state.pile,0);
        assert.equal(state.turn,0);
        assert.ok(state.burned>0);
      }

      if(prompt.startsWith('1 of')) assert.deepEqual(state.slots,[3,3]);
      if (['3 of 5','4 of 5'].includes(prompt)) return;
      await page.waitForSelector(state.sel,{visible:true});
      await page.tap(state.sel);
      if(code==='*') {
        await page.waitForFunction(sel => document.querySelector('#bPlay').offsetWidth || !window.__ms.game().players[0].hand.some(c=>String(c.id)===document.querySelector(sel).dataset.id), {}, state.sel);
        if(await page.$eval('#bPlay',b=>!!b.offsetWidth && !b.disabled)) await page.tap('#bPlay');
      }
    };
    for(const [i,c] of ['3S','4H','2H','JC','10H'].entries()) await step((i+1)+' of 5',c);
    await step('Your turn again','*');
    await caption('Three Queens');
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/up.png'});
    await caption('Four of a kind');
    assert.equal(await page.evaluate(()=>window.__ms.game().lastEvent.burned),true);
    await caption('Three face down');
    assert.equal(await page.evaluate(()=>window.__ms.game().pile.length),0);
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/down.png'});
    await caption('The 5 stays with you');
    assert.deepEqual(await page.evaluate(()=>window.__ms.game().players[0].hand.map(c=>c.rank)),['5']);
    await caption('The final flip');
    if (!process.env.QUICK) {
      await page.waitForSelector('.card.big.ok',{visible:true,timeout:10000});
      if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/verdict.png'});
    }
    await caption('You’re out!');
    assert.deepEqual(await page.evaluate(()=>{
      const g=window.__ms.game(), p=g.players[0];
      return [g.phase,p.out,p.hand.length,p.up.length,p.down.length,g.pile.slice(-3).map(c=>c.rank)];
    }),['over',true,0,0,0,['5','9','A']]);
    await page.waitForSelector('#capNext',{visible:true});
    assert.ok(await page.evaluate(()=>document.querySelector('#capT').getBoundingClientRect().right < document.querySelector('#capNext').getBoundingClientRect().left));
    if (process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/finish.png'});
    await page.tap('#capNext');
    console.log('Tapped Finish',await page.$eval('#cap', el=>el.className));
    await page.waitForSelector('#hLearn',{visible:true});
    assert.deepEqual(errors,[]);
    console.log('PASS guided hand');
  } catch(e) {
    console.error(e,errors); console.error( await page.$eval('#capT',el=>el.innerText));
    await page.screenshot({path:'/tmp/shipfail.png'});
    throw e;
  } finally { await browser.close(); }
})();
