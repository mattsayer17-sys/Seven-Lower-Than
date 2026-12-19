'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {transformSync} = require('esbuild');
const fs = require('node:fs');
// Load the actual UI modules with isolated storage and transport. No network.
function loadUI(name, modules, fetch) {
  const source = fs.readFileSync(require.resolve('../src/ui/'+name+'.js'),'utf8');
  const module = { exports:{} };
  const {code}=transformSync(source,{format:'cjs'});
  new Function('module','require','fetch','window',code)(module,key=>modules[key]||{},fetch,{});
  return module.exports;
}
const day = i=>new Date(Date.UTC(2026,10,30+i)).toISOString().slice(0,10);

test('Daily totals, one missed day, second gap, restart and month rollover',()=>{
  const {dailyStreak,dailyStats}=loadUI('daily',{});
  const p={daily:{}};
  for(const i of [0,1,3,4,5,7]) p.daily[day(i)]={res:i===1?'mouse':'win'};
  assert.equal(dailyStreak(p,day(5)),5);
  assert.equal(dailyStreak(p,day(7)),4);
  assert.equal(dailyStreak(p,day(8)),4);
  assert.equal(dailyStreak(p,day(9)),0);
  assert.deepEqual(dailyStats(JSON.parse(JSON.stringify(p))),{played:6,wins:5,best:5});
});
test('Daily best equals the highest actual streak for every 12-day history',()=>{
  const {dailyStreak,dailyStats}=loadUI('daily',{});
  for(let n=0;n<4096;n++) {
    const p={daily:{}};
    let maximum=0;
    for(let k=0;k<12;k++) if(n & (1<<k)) {
      p.daily[day(k)]={res:'win'};
      maximum=Math.max(maximum,dailyStreak(p,day(k)));
    }
    assert.equal(dailyStats(p).best,maximum,'history '+n.toString(2));
  }
});
test('Offline Daily upload survives restart, waits before ranking and accepts a duplicate only for the same score key',async()=>{
  const today=day(1);
  let p={name:'Tester',daily:{[today]:{res:'win',turns:38,picked:0,left:0}}};
  const requests=[];
  const modules={
    '../online-config.js':{url:'https://local.invalid',key:'test'},
    '../names.js':require('../src/names'),
    './feedback.js':{offlineReview:()=>false,anonId:()=>'device_only',
      sendRecord:(table,row)=>transport('/'+table,{body:JSON.stringify(row)})},
    './saveprogress.js':{backupSoon(){}},
    './profile.js':{prof:()=>p}, './state.js':{save(){}}
  };
  const transport=async (url,init)=>{
    requests.push(JSON.parse(init.body));
    if(requests.length===1) throw Error('offline');
    if(url.endsWith('/shed_daily'))return {status:409,json:async()=>({code:'23505'})};
    return {ok:true,json:async()=>({rank:1,players:2})};
  };
  const api=()=>loadUI('dailyshow',modules,transport);
  await api().submitDaily(today,p.daily[today]);
  assert.equal(p.daily[today].pending,true);
  p=JSON.parse(JSON.stringify(p));
  const board=api();
  assert.equal((await board.fetchBoard(today)).rank,1);
  assert.equal(p.daily[today].pending,undefined);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(requests[2].p_anon,requests[0].anon);
  assert.notEqual(requests[0].anon,'device_only');
  await board.fetchBoard(today);
  assert.equal(requests.length,4);
  assert.equal(requests[3].p_day,today);
});
