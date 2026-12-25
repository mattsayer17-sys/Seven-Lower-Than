'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {transformSync} = require('esbuild');
const fs = require('node:fs');

function profile(p) {
  const src = fs.readFileSync(require.resolve('../src/ui/profile.js'),'utf8');
  const modules = {
    './friends.js': {recordDuel(){}},
    './cup.mjs': {advanceCup(){}, duel(){}, observe(){}},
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
  recordGame(game({daily:'2026-12-23',counted:true}),1,true);
  assert.equal(voyage(p).xp,15);
  const online=()=>({...game({online:true}),matchCode:'ABCDEF'});
  recordGame(online(),1,true);
  const duplicate=online();
  recordGame(duplicate,1,true);
  assert.equal(voyageResultHTML(duplicate),'');
  assert.equal(voyage(p).xp,25);
});
test('Treasure allows one missed UTC deal per week, banks rewards and repeats',()=>{
  const {treasure,voyage}=profile({});
  const day=i=>'2026-12-'+String(i).padStart(2,'0');
  const p={daily:{}};
  for (const n of [1,2,4,5,6,7,8]) p.daily[day(n)]={};
  assert.equal(treasure(p,day(8)).steps,7);
  assert.equal(treasure(p,day(8)).chests,1);
  assert.equal(voyage(p).xp,35+55);
  assert.equal(treasure(p,day(9)).steps,0);
  p.daily[day(9)]={};
  assert.equal(treasure(p,day(9)).steps,1);
  assert.equal(treasure(JSON.parse(JSON.stringify(p)),day(16)).best,7);
  const short={daily:{[day(1)]:{},[day(3)]:{},[day(5)]:{}}};
  assert.equal(treasure(short,day(5)).steps,1);
  assert.equal(treasure(short,day(7)).steps,0);
});

test('Solo secrets are held until a counted finish and only celebrated once',()=>{
  const p={id:'p',g:1,w:1,m:0,ach:{win1:1,clean:1,flawless:1,shutout:1,quick:1},h2h:{},daily:{}};
  const {recordGame,voyageResultHTML,secretsHTML}=profile(p);
  const game=()=>({meta:{keys:[]},players:[{},{}],finished:[0,1],loser:1,turns:45,_ach:{blindTen:true,salvage:true,blaze:true}});
  const g=game();
  assert.doesNotMatch(secretsHTML(p),/Deep salvage/);
  recordGame(g,0,false);
  assert.match(voyageResultHTML(g),/Deep salvage/);
  assert.match(secretsHTML(p),/3\/6/);
  const g2=game();
  recordGame(g2,0,false);
  assert.doesNotMatch(voyageResultHTML(g2),/Deep salvage/);
});
