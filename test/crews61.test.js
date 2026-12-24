const { test } = require('node:test');
const assert = require('node:assert/strict');
const {dailyLeaders,crewScores} = require('../src/ui/crewscore.mjs');
test('Crew standings exclude invites and switch date ranges without mutating results',()=>{
  const crew={members:[{week:2,wins:2,games:3,played:4},{week:1,wins:10,games:2,played:30},{pending:true,wins:50}]};
  assert.deepEqual(crewScores(crew,true).map(x=>x.wins),[2,1]);
  assert.deepEqual(crewScores(crew,false).map(x=>x.wins),[10,2]);
});
test('Daily friends distinguish namesakes and separate Monday from yesterday',()=>{
  const today='2027-01-04',yesterday='2027-01-03';
  const data={today,monday:today,daily:[{day:today,key:1,name:'Max',res:'win',turns:16},{day:today,key:2,name:'Max',res:'win',turns:12},{day:yesterday,key:2,name:'Max',res:'win',turns:10}]};
  assert.deepEqual(dailyLeaders(data,'today').map(x=>x.turns),[12,16]);
  assert.deepEqual(dailyLeaders(data,'yesterday').map(x=>x.turns),[10]);
  assert.deepEqual(dailyLeaders(data,'week').map(x=>x.wins),[1,1]);
});
