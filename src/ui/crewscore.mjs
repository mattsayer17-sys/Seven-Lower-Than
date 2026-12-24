export function dailyLeaders(data, period) {
  const yesterday = new Date(Date.parse(data.today)-86400000).toISOString().slice(0,10);
  if (period === 'week') {
    const groups = new Map();
    for (const d of data.daily.filter(x=>x.day>=data.monday)) {
      const row = groups.get(d.key) || {name:d.name,me:d.me,wins:0,played:0};
      row.played++;
      if (d.res==='win') row.wins++;
      groups.set(d.key,row);
    }
    return [...groups.values()].sort((a,b)=>b.wins-a.wins);
  }
  const order = {win:0,safe:1,mouse:2};
  return data.daily.filter(x=>x.day===(period==='today'?data.today:yesterday))
    .sort((a,b)=>order[a.res]-order[b.res] || (a.res==='win'?0:a.left-b.left) || a.turns-b.turns);
}
export function crewScores(crew,week) {
  return crew.members.filter(x=>!x.pending).map(x=>({...x,wins:week?x.week:x.wins,played:week?x.games:x.played}))
    .sort((a,b)=>b.wins-a.wins);
}
