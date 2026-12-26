const test=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../src/engine.js');
test('Solo personalities preserve legal play and the full deck across 2–5 seats',async()=>{
  const {soloChoice}=await import('../src/ui/solo-choice.mjs');
  const changed=new Set();
  for(let seed=0;seed<120;seed++){
    const g=engine.newGame({seed,players:2+seed%4,names:['You','Kit','Bea','Finn','Tess']});
    g.players.forEach((p,i)=>{p.rp=.1;engine.cpuSwap(g,i);});
    engine.startPlay(g);
    for(let n=0;g.phase==='play' && n<1500;n++){
      const i=g.turn;
      const base=engine.cpuChoose(g,i);
      const d=soloChoice(g,i,base,engine);
      if(d!==base)changed.add(g.players[i].name);
      const r=d.kind==='play'?engine.play(g,i,d.ids):d.kind==='blind'?engine.playBlind(g,i,d.id):
        d.kind==='done'?engine.followDone(g,i):engine.pickUp(g,i);
      assert.ok(r.ok,'seed '+seed+' turn '+n+' '+r.err);
    }
    assert.equal(g.phase,'over','seed '+seed);
    const deck=g.draw.concat(g.burned,g.pile,...g.players.flatMap(p=>[p.hand,p.up,p.down]));
    assert.equal(deck.length,52);
    assert.equal(new Set(deck.map(c=>c.id)).size,52);
  }
  assert.ok(changed.has('Kit') && changed.has('Finn'));
});
test('Daily, online, tutorial, other levels and repeat recovery keep original choices',async()=>{
  const {soloChoice}=await import('../src/ui/solo-choice.mjs');
  const g=engine.newGame({seed:9}),p=g.players[1],d={kind:'play',ids:[1]};
  p.name='Kit';p.rp=.1;
  for (const patch of [{online:true},{meta:{daily:'today'}},{meta:{tour:true}},{repeats:3}])
    assert.equal(soloChoice({...g,...patch},1,d,null),d);
  for(const rp of [.02,.4]){p.rp=rp;assert.equal(soloChoice(g,1,d,null),d);}
});

test('Kit keeps pairs during refills, then sheds a pair when only one card would remain',async()=>{
  const {soloChoice}=await import('../src/ui/solo-choice.mjs');
  const g=engine.newGame({seed:123}),p=g.players[1];
  p.rp=.1;p.name='Kit';p.hand=[{id:1,rank:'5'},{id:2,rank:'9'},{id:3,rank:'9'}];
  const d={kind:'play',ids:[1]};
  assert.equal(soloChoice(g,1,d,engine),d);
  g.draw=[];
  assert.deepEqual(soloChoice(g,1,d,engine).ids,[2,3]);
});

test('A single result is not presented as a streak',async()=>{
  const {formLine}=await import('../src/ui/cup.mjs');
  assert.equal(formLine({run:1}),'Won the last hand');
  assert.equal(formLine({run:-1}),'Lost the last hand');
  assert.equal(formLine({run:2}),'Won 2 in a row');
});
