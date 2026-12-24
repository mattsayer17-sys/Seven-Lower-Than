import { T } from './reveal.js';

// Portrait coordinates match the 390 x 844 game viewport, including its header.
export const WIDTH = 780, HEIGHT = 1688;
const leadAt = 2000, step = 1300;
export function timeline(moment) {
  const lift = moment.moves.length ? leadAt + step*(moment.moves.length-1) + 2750 : leadAt;
  const beats=[];
  if(moment.blind) {
    for(let t=moment.moves.length?lift-2750:0;t<lift;t+=1150) beats.push(t);
    for(let t=lift+T.hold+430;t<lift+T.verdict;t+=430) beats.push(t);
  }
  const land = lift + (moment.blind ? T.release : 450);
  const resultAt = land + 2000;
  return {beats,plays:moment.moves.map((_,i)=>leadAt+i*step),lift,land,resultAt,duration:resultAt+3100};
}
const clamp = x => Math.min(1, Math.max(0,x));
const ease = x => (1-Math.cos(Math.PI*clamp(x)))/2;
function pose(a,b,t) {
  return Object.fromEntries(['cx','cy','rot','s'].map(k=>[k,a[k]+(b[k]-a[k])*t]));
}

export function frame(ctx,m,ms) {
  const {deck,felt,header,width:w,L,lift,land,resultAt} = m;
  const y=L.centerCy, focus=m.blind ? ease((ms-lift)/700)-ease((ms-land)/700) : 0;
  const index=Math.max(0,Math.min(m.moves.length-1,Math.floor((ms-leadAt)/step)));
  const lead=m.moves[index], nextTable=m.moves[index+1]?.before || m;
  const travel=lead?clamp((ms-m.plays[index])/310):1;
  const table=ms>=land ? m.after : lead && (travel<1 || lead.burn && ms-m.plays[index]<820) ? lead.before : nextTable;
  const beat=m.beats.filter(t=>t<=ms).at(-1);
  if(beat!=null && ms-beat<1100) {
    const t=(ms-beat)/1100;
    const strength=t<.12?t*5:t<.24?.6-(t-.12)*3.5:t<.36?.18+(t-.24)*2.67:.5*(1-t)/.64;
    ctx.save();
    ctx.shadowColor='rgba(200,30,30,'+strength+')';ctx.shadowBlur=110;
    ctx.strokeStyle='#c81e1e';ctx.lineWidth=100;
    ctx.strokeRect(-52,-52,494,904);
    ctx.restore();
  }
  ctx.setTransform(2,0,0,2,0,0);
  ctx.drawImage(header,0,0,390,44);
  ctx.drawImage(felt,0,44,390,800);
  ctx.save();
  ctx.translate(0,44);
  function label(str,x,cy,size,color='#fff',weight=600,max=370) {
    ctx.save();
    ctx.font=weight+' '+size+'px system-ui, sans-serif';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.fillStyle=color;
    ctx.shadowColor='#04182499';
    ctx.shadowBlur=4;
    ctx.fillText(str,x,cy,max);
    ctx.restore();
  }
  function card(p,c,flip=1,glow=0) {
    const index=c?.rank==='Joker'?53:c ? 'SHDC'.indexOf(c.suit)*13 + ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].indexOf(c.rank) : 52;
    ctx.save();
    ctx.translate(p.cx,p.cy);
    ctx.rotate(p.rot*Math.PI/180);
    ctx.scale(p.s*Math.max(.025,flip),p.s);
    ctx.beginPath();
    ctx.roundRect(-w/2,-w*.7,w,w*1.4,w*.1);
    ctx.shadowColor=glow ? 'rgba(255,219,145,'+glow+')' : '#01102088';
    ctx.shadowBlur=glow ? 65 : p.nosh ? 0 : 9;
    ctx.shadowOffsetY=glow ? 0 : 5;
    ctx.fillStyle='#fff';
    ctx.fill();
    if (glow) {ctx.strokeStyle='#f1d9a6';ctx.lineWidth=3;ctx.stroke();}
    ctx.shadowColor='transparent';
    ctx.clip();
    ctx.drawImage(deck,index%8*240,Math.floor(index/8)*336,240,336,-w/2,-w*.7,w,w*1.4);
    ctx.restore();
  }
  function chip(text,x,cy,active) {
    ctx.font='700 12px system-ui';
    const width=Math.min(130,ctx.measureText(text).width+35);
    ctx.beginPath();
    ctx.roundRect(x,cy-12,width,24,11);
    ctx.fillStyle='#0e1c39';ctx.fill();
    if(active){ctx.strokeStyle='#ffdc82';ctx.lineWidth=1.6;ctx.stroke();}
    ctx.beginPath();ctx.arc(x+12,cy,4,0,2*Math.PI);
    ctx.fillStyle=active?'#ffdc82':'#87ae47';ctx.fill();
    label(text,x+width/2+7,cy,12,'white',700,width-25);
  }
  const turn=ms>=land ? -1 : lead && ms<leadAt ? lead.seat : m.moves[index+1]?.seat ?? m.seat;
  ctx.save();
  ctx.globalAlpha=1-focus;
  chip('You',9,L.meHandCy-78,turn===0);
  L.seats.forEach((seat,i)=>chip(m.seats[i+1],L.m===1 ? 10 : Math.max(2,seat.cx-seat.w/2+4),seat.labelTop+20,turn===i+1));
  const who=m.seats[m.seat];
  let status=table.prompt || (turn===0 ? (m.blind && (!lead || ms>=leadAt) ? 'Pick a hidden card' : 'Your turn') : m.seats[turn]+' is thinking…');
  if (ms>=land) status=who+(m.blind?' flipped ':' played ')+m.played.map(c=>c.rank+('♠♥♦♣'['SHDC'.indexOf(c.suit)]||'')).join(' ')+' ('+who+(m.mine?' are':' is')+' out'+(m.seats.length===2?', 1st':'')+')';
  label(status,195,L.statusY+19,15);
  if (lead && ms>=leadAt && ms<lift) label(m.seats[lead.seat]+' played '+lead.moves.map(({to})=>to.face.rank+('♠♥♦♣'['SHDC'.indexOf(to.face.suit)]||'')).join(' '),195,L.statusY+39,12,'#e9eae5',450);
  ctx.restore();
  ctx.fillStyle='#071d2055';ctx.beginPath();ctx.roundRect(195-w*.53,y-w*.76,w*1.06,w*1.52,12);ctx.fill();
  label('Draw empty',L.drawX,y+w*.94,12,'#dbe4de',450);
  if(table.burned)label('Burned '+table.burned,L.burnX,y+w*.65,12,'#dbe4de',450);
  for (const p of table.cards) {
    if (table===m && p.seat===m.seat && ms>=lift) continue;
    if (table===lead?.before && lead.moves.some(x=>x.from===p)) continue;
    let at=p;
    if (table===lead?.before && travel && p.id!=null) {
      const next=nextTable.cards.find(q=>q.id===p.id);
      if(next) at=pose(p,next,ease(travel));
    }
    card(at,p.face);
    if (p.zone==='up' && p.seat===0 && table.cards.some(q=>q.seat===0 && q.zone==='hand')) {
      ctx.save();ctx.translate(p.cx,p.cy);ctx.fillStyle='#080f1c66';
      ctx.beginPath();ctx.roundRect(-w/2,-w*.7,w,w*1.4,w*.1);ctx.fill();ctx.restore();
    }
  }
  if(table===lead?.before)for(const {from,to} of lead.moves) {
    const u=1-Math.pow(1-clamp(travel/.875),1.55), at=pose(from,to,u);
    at.cy-=Math.sin(u*Math.PI)*w*.22;
    if(lead.burn && travel===1) {
      const t=ease((ms-m.plays[index]-530)/290);
      Object.assign(at,pose(at,{cx:L.burnX,cy:y,rot:0,s:.62},t));
    }
    card(at,!from.face && travel<.5 ? null : to.face,from.face?1:Math.abs(Math.cos(travel*Math.PI)));
  }
  if (focus>0) {
    const shade=ctx.createRadialGradient(195,360,0,195,360,370);
    shade.addColorStop(0,'rgba(0,0,0,'+.15*focus+')');
    shade.addColorStop(1,'rgba(0,0,0,'+.72*focus+')');
    ctx.fillStyle=shade;ctx.fillRect(0,0,390,800);
  }
  if(ms>=lift && ms<land) {
    const last=m.cards.filter(p=>p.seat===m.seat);
    m.played.forEach((c,i)=>{
      const from=last.find(p=>p.face?.rank===c.rank && p.face.suit===c.suit)||last[i];
      if(!from)return;
      const age=ms-lift;
      const hero={cx:195,cy:(y+L.meTableCy)/2,rot:0,s:1.9};
      if(age>=T.hold && age<T.turn)hero.rot=-2.5*Math.cos((age-T.hold)*Math.PI/750);
      const end=m.after.cards.find(p=>p.face?.suit===c.suit && p.face.rank===c.rank)||{cx:L.burnX,cy:y,s:.62,rot:0};
      const destination=m.blind?pose(hero,{cx:L.pileX,cy:y,s:1,rot:0},ease((age-T.release+380)/380)):end;
      const at=pose(from,destination,ease(age/(m.blind?750:450)));
      const t=m.blind?clamp((age-T.turn)/(T.verdict-T.turn)):from.down?clamp(age/310):1;
      card(at,t>=.5?c:null,.025+.975*Math.abs(Math.cos(t*Math.PI)),m.blind?ease((age-T.verdict)/350):0);
    });
  }
  ctx.restore();
  if (ms>=resultAt) {
    const fade=ease((ms-resultAt)/400);
    ctx.save();ctx.globalAlpha=fade;
    const bg=ctx.createLinearGradient(0,0,0,844);
    for(const t of [0,.47,.55,1])bg.addColorStop(t,t===0||t===1?'#001c1980':'#001c19ed');
    ctx.fillStyle=bg;ctx.fillRect(0,0,390,844);
    label(m.name,195,380+10*(1-fade),39,'white',850,352);
    const tag=m.blind?'BLIND FINISH':m.burnedOut?'BURN TO FINISH':m.moves?.length>=3?'WINNING RUN':'FINAL PLAY';
    label(tag,195,304,19,'#ffda72',800);
    label('Think you can beat me?',195,546,21,'white',700);
    label('playshiphead.com',195,579,18,'#ffda72',800);
    label(m.result,195,453,74,m.lost?'#ffa28b':'#ffda72',900);
    ctx.restore();
  }
}
