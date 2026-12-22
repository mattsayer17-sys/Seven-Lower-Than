// Two simulated players, real game handler with an in-memory social RPC.
'use strict';
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const { handle } = require('../server/handler.js');
const { FakeDb,lobbyOf } = require('../server/fakedb.js');

(async () => {
  const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/usr/bin/google-chrome',args:['--no-sandbox']});
  const db = new FakeDb();
  const ids = [1,2].map(n => '00000000-0000-4000-b000-00000000000'+n);
  let accepted = false, invite, hidden = false, stranger = false;
  db.rpc = async (name,p) => {
    if (name==='shed_hit') return {data:true};
    assert.equal(name,'shed_social');
    const i = ids.indexOf(p.p_uid);
    if (p.p_action==='accept') accepted=true;
    if (p.p_action==='invite') invite=p.p_code;
    if (p.p_action==='look') stranger=true;
    if (p.p_action==='decline') stranger=false;
    if (i && stranger) return {data:{looking:true,items:[{id:ids[0],stranger:true,format:'classic',invite,name:'Host',seconds:60}]}};
    if (p.p_action==='hide') hidden=true;
    if (p.p_action==='show') hidden=false;
    return {data:{items:[{id:ids[1-i],name:i?'Host':'Guest',state:accepted?'Online':i?'Requested':'Request',
      sent:!!invite&&!i,invite:i?invite:null,seconds:60}],hidden,recent:[]}};
  };
  const errors=[];
  async function player(i) {
    const page=await browser.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.setViewport({width:375,height:812});
    await page.exposeFunction('rpc',body=>handle(db,ids[i],body));
    await page.exposeFunction('lobby',code=>lobbyOf(db,code));
    await page.evaluateOnNewDocument(uid=>{
      window.__MS_FAST=true;
      window.__MS_TRANSPORT={uid,testFriends:true,call:window.rpc,lobby:window.lobby};
    },ids[i]);
    await page.goto(pathToFileURL(process.argv[2]).href);
    const click=async s=>{
      await page.waitForSelector(s,{timeout:5000});
      await page.$eval(s,e=>e.click());
    };
    await click('#bNew'); await click('#mode button[data-m="online"]'); await click('#rNew');
    return {page,click};
  }
  try {
    const a=await player(0);
    await a.click('#friendSummary'); await a.click('[data-social="accept"]');
    await a.click('[data-social="hide"]'); await a.click('[data-social="show"]');
    await a.page.waitForSelector('[data-quick-invite]',{visible:true,timeout:5000});
    await a.page.$eval('[data-quick-invite]',b=>{b.click();b.click();});

    await a.page.waitForFunction(()=>document.querySelector('#friendBox').textContent.includes('Invited'));
    assert.equal(db.t.shed_tables.length,1);
    assert.ok(await a.page.$('#olWa[href*="wa.me"]'));
    const b=await player(1);
    await b.click('[data-social="look"]');
    await b.page.waitForSelector('[data-social="block"]',{timeout:5000});
    assert.match(await b.page.$eval('#friendBox',e=>e.textContent),/Yes, playNo thanks/);
    await b.click('[data-social="decline"]');
    await b.page.waitForSelector('[data-social="block"]',{hidden:true,timeout:5000});
    assert.equal(lobbyOf(db,invite).seats.length,1);
    await b.click('[data-social="open"]');
    await b.page.waitForSelector('#olSeats .row',{timeout:5000});
    assert.equal(lobbyOf(db,invite).seats.length,2);
    assert.deepEqual(errors,[]);
    console.log('Passed friend acceptance, visibility, host invite, WhatsApp, decline a stranger and one-tap seating.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
