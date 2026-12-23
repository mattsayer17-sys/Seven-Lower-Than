'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {transformSync} = require('esbuild');
const fs = require('node:fs');

function profile(p) {
  const src = fs.readFileSync(require.resolve('../src/ui/profile.js'),'utf8');
  const modules = {
    './state.js': {store:{P:{list:[p], cur:p.id}}, save(){}},
    './dom.js': {esc:String,$:()=>({style:{}, setAttribute(){}})},
    '../engine.js': {RANK_LIST:[]},
    './saveprogress.js': {backupSoon(){}},
    './daily.js': {dailyStreak:()=>1}
  };
  const m={exports:{}};
  new Function('module','require', transformSync(src,{format:'cjs'}).code)(m, k=>modules[k]||{});
  return m.exports;
}

test('Existing profiles earn retrospective ranks. Only unlocked frames can be equipped.',()=>{
  const {voyage}=profile({});
  assert.equal(voyage({}).remaining,10);
  const p={g:4,w:1,daily:{a:{},b:{}},flags:{frame:6}};
  assert.equal(voyage(p).xp,60);
  assert.equal(voyage(p).frame,2);
  p.flags.frame=0;
  assert.equal(voyage(p).frame,0);
  p.g=400;
  assert.equal(voyage(p).progress,100);
  assert.equal(voyage(p).remaining,0);
});

test('Only counted finishes show rewards. Reopening and duplicate online codes cannot generate bonus XP.',()=>{
  const p={id:'p',g:0,w:0,m:0,ach:{daily1:1},h2h:{},daily:{}};
  const {recordGame,voyage,voyageResultHTML}=profile(p);
  const game=meta=>({meta:{keys:[],...meta},players:[{hand:[],up:[],down:[]},{}],finished:[1,0],loser:0});
  for(const meta of [{tour:true},{daily:'2026-12-23',counted:false}]) {
    const g=game(meta);
    recordGame(g,1,true);
    assert.equal(voyageResultHTML(g),'');
  }
  const d=game({daily:'2026-12-23',counted:true});
  recordGame(d,1,true);
  recordGame(d,1,true);
  assert.match(voyageResultHTML(d),/\+15 XP.*Lookout frame unlocked/);
  const online=()=>({...game({online:true}),matchCode:'ABCDEF'});
  recordGame(online(),1,true);
  const duplicate=online();
  recordGame(duplicate,1,true);
  assert.equal(voyageResultHTML(duplicate),'');
  assert.equal(voyage(p).xp,25);
});
