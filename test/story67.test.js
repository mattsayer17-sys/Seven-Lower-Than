const test=require('node:test');
const assert=require('node:assert/strict');
test('Stories follow public actions and award the right seat',async()=>{
  const {observe}=await import('../src/ui/cup.mjs');
  const {tableStory}=await import('../src/ui/table-story.mjs');
  const g={players:[{}, {name:'Mia'}],finished:[1,0],rules:{ranks:{3:{effect:'stinger'}}}};
  const cards=[{rank:'3'},{rank:'3'}];
  observe(g,{pi:0,type:'pickup',cards,count:2});
  assert.equal(tableStory(g,'You'),'');
  observe(g,{pi:0,type:'play',cards});
  assert.equal(tableStory(g,'You'),'You played 2 stingers!');
  for(let i=0;i<2;i++) observe(g,{pi:1,type:'blind',success:false,picked:3});
  assert.equal(tableStory(g,'You'),'Mia missed 2 blind flips and still won!');
  observe(g,{pi:0,forced:{pi:1,count:21}});
  assert.equal(tableStory(g,'You'),'Mia picked up 21 cards and still won!');
  g.left=[0];
  assert.equal(tableStory(g,'You'),'');
});
test('Only display confirmed local set for this human match',async()=>{
  const {currentSet}=await import('../src/ui/table-story.mjs');
  const g={online:true,matchCode:'ABCDE',players:[{},{}]};
  const d={code:'ABCDE',w:2,l:1};
  assert.deepEqual(currentSet(g,d),[2,1]);
  for(const patch of [{bots:[1]},{left:[0]},{matchCode:'old'},{online:false},{stalemate:true},{players:[{},{},{}]}])
    assert.equal(currentSet({...g,...patch},d),null);
});
