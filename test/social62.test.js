const test = require('node:test');
const assert = require('node:assert/strict');
const {handle} = require('../server/handler.js');
const {FakeDb} = require('../server/fakedb.js');
const {buildSync} = require('esbuild');
const {outputFiles} = buildSync({entryPoints:[require.resolve('../src/ui/crews.js')],
  bundle:true, external:['./dom.js','./feedback.js','./sheets.js','./online.js','./profile.js','./daily.js'], platform:'node', format:'cjs', write:false});
const mod = {exports:{}};
require('node:vm').runInNewContext(outputFiles[0].text, {
  module:mod, require:()=>({})
});
const {championship} = mod.exports;

test('weekly championship shows ties, accurate gaps, Sunday, and only the previous week crown', () => {
  const c={members:[{me:true,week:2},{week:2},{pending:true,week:5}],hall:[{week:'2026-12-14'},{week:'2026-12-07'}]};
  const read=day=>championship(c,'2026-12-21',day||'2026-12-27');
  assert.equal(read().title,'Sunday final');
  assert.equal(read().hint,'Tied for first');
  assert.equal(read().defending.length,1);
  c.members[0].week=1;
  assert.equal(read().hint,'1 win to draw level');
  c.members[0].week=3;
  assert.equal(read().hint,'You lead by 1');
  assert.equal(read('2026-12-23').title,'Weekly championship');
  c.members[1].pending=true;
  assert.equal(read().hint,'Invite your first challenger');
});

test('reminders default off, validate zone, isolate accounts and support unsubscribing',async()=>{
  const db=new FakeDb();
  db.t.shed_profiles=[{id:'a',name:'Alex'},{id:'b',name:'Blake'}];
  const prefs=(data={},id='a')=>handle(db,id,{op:'alerts62',...data});
  const disabled={ok:true,deal:false,rivals:false,crew:false};
  assert.deepEqual((await prefs()).body,disabled);
  const chosen={save:true,zone:'Europe/London',deal:true,rivals:false,crew:true,player:'b'};
  assert.equal((await prefs({...chosen,zone:'Unknown/Place'})).status,400);
  assert.equal((await prefs({...chosen,deal:'yes'})).status,400);
  assert.equal((await prefs(chosen)).status,200);
  assert.deepEqual((await prefs()).body,{...disabled,deal:true,crew:true});
  assert.deepEqual((await prefs({},'b')).body,disabled);
  db.t.shed_alerts62[0].last_sent='unchanged';
  await prefs({...chosen,...disabled});
  assert.deepEqual((await prefs()).body,disabled);
  assert.equal(db.t.shed_alerts62[0].last_sent,'unchanged');
});
