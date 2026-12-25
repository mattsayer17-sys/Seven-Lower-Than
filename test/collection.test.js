'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {transformSync} = require('esbuild');
const fs = require('node:fs');

function load(p, pack) {
  const code=transformSync(fs.readFileSync(require.resolve('../src/ui/collection.js'),'utf8'),{format:'cjs'}).code;
  const modules={
    './deck-art.mjs':require('../src/ui/deck-art.mjs'),
    './profile.js':{prof:()=>p,voyage:()=>({xp:p.xp})},
    './state.js':{save(){}}, './saveprogress.js':{backupSoon(){}},
    './dom.js':{$:()=>null}
  };
  const m={exports:{}}, style={};
  new Function('module','require','window','document',code)(m,key=>modules[key]||{},
    {Capacitor:{Plugins:{ShipNative:{captainPack:pack}}}}, {getElementById:()=>style});
  return {...m.exports, style};
}

test('Collection respects profile XP, offline reload and original deck settings',()=>{
  const p={xp:9}, api=load(p);
  assert.equal(api.equip('deck','tide'),false);
  assert.equal(api.collectionSummary(),'1 XP to High Tide');
  p.xp=60;
  assert.deepEqual(api.newRewards(9,60),['High Tide','Lagoon','Aurora']);
  assert.equal(api.equip('deck','tide'),true);
  assert.equal(api.equip('felt','lagoon'),true);
  assert.equal(api.equip('win','aurora'),true);
  assert.match(api.style.textContent,/--backimg/);
  assert.match(api.style.textContent,/--f1/);
  assert.equal(load(JSON.parse(JSON.stringify(p))).celebration().id,'aurora');
  assert.equal(api.equip('deck','base'),true);
  assert.doesNotMatch(api.style.textContent,/--backimg/);
  p.xp=0;
  assert.equal(api.celebration().id,'classic');
});

test('Stored flags and high XP cannot substitute for a verified pack',async()=>{
  const p={xp:9000,flags:{collection:{deck:'captain'}}};
  for (const owned of [false,true]) {
    const api=load(p,async ({action})=>{ assert.equal(action,'check'); return {owned,price:'£1'}; });
    assert.equal(api.selected('deck').id,'base');
    api.applyCollection();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(api.equip('felt','captain'),owned);
    assert.equal(api.selected('deck').id,owned?'captain':'base');
  }
});

test('Every settings deck carries the house monogram and retains its colour',()=>{
  const {BACKS,backURI,houseMark}=require('../src/ui/deck-art.mjs');
  for (const [key,colors] of Object.entries(BACKS)) {
    const svg=decodeURIComponent(backURI(key));
    assert.ok(svg.includes(houseMark().split('>')[0]));
    assert.ok(svg.includes(colors[1]));
  }
});
