import { $, esc } from './dom.js';
import { showModal, hideModal } from './sheets.js';
import { getTransport, showOnline } from './online.js';
import { prof } from './profile.js';
import { copyText } from './daily.js';
import { offlineReview } from './feedback.js';
import CFG from '../online-config.js';
import Names from '../names.js';
import { dailyLeaders, crewScores } from './crewscore.mjs';

async function rpc(p_action='list',p_crew=null,p_peer=null,p_value=null,history=false) {
  const t=getTransport(), uid=t.uid;
  if (!uid || offlineReview()) throw Error('Play online first to set up your player.');
  const send=()=>fetch(CFG.url+'/rest/v1/rpc/shed_crew61',{
    method:'POST',headers:{apikey:CFG.key,Authorization:'Bearer '+t.token,'Content-Type':'application/json'},
    body:JSON.stringify({p_action,p_crew,p_peer,p_value}), signal:AbortSignal.timeout(10000)
  });
  let response=await send();
  if (response.status===401 && uid===t.uid && await t.account() && uid===t.uid) response=await send();
  if (!response.ok || uid!==t.uid) throw Error('Crews unavailable. Check your connection and retry.');
  const data=await response.json();
  if(data.error) throw Error(data.error);
  // History is additive. The Build 61 API still serves invitations during rollout.
  if (history && data.crews?.some(c=>!c.pending)) {
    try {
      const r=await fetch(CFG.url+'/rest/v1/rpc/shed_hall62',{
        method:'POST',headers:{apikey:CFG.key,Authorization:'Bearer '+t.token,'Content-Type':'application/json'},
        body:'{}',signal:AbortSignal.timeout(4000)
      });
      if(r.ok) {
        const hall=await r.json();
        for(const c of data.crews) c.hall=hall[c.id]||[];
      }
    } catch { /* standings can still be viewed */ }
  }
  if(uid!==t.uid) throw Error('Player changed. Reopen Crews.');
  return data;
}

export async function crewPreview() {
  try {
    const data=await rpc(), c=data.crews[0], rows=dailyLeaders(data,'today').filter(x=>!x.me);
    const table=c?crewScores(c,true):[], me=table.find(x=>x.me);
    const position=me?.played && table.length>1 ? championship(c,data.monday,data.today).hint : me?.played ? '#'+(1+table.filter(x=>x.wins>me.wins).length)+' this week' : table.length+' members';
    const best=rows[0], own=dailyLeaders(data,'today').find(x=>x.me);
    const beaten=own && best?.res==='win' && (own.res!=='win'||best.turns<own.turns);
    return {crew:c?(c.pending?'Invitation · '+c.name:c.name+' · '+position):'',
      daily:beaten?best.name+' beat your score':rows.length?rows.length+' friend'+(rows.length===1?'':'s')+' played today':''};
  } catch {return {crew:'',daily:''};}
}

export function championship(c,monday,today) {
  const table=crewScores(c,true), own=table.find(x=>x.me);
  const gap=table[0]?.wins-own?.wins, sunday=Date.parse(today)-Date.parse(monday)===6*86400000;
  const title=sunday?'Sunday final':'Weekly championship';
  let hint='Take the first win';
  if (table.length<2) hint='Invite your first challenger';
  else if (table[0].wins) {
    hint=gap>0 ? gap+' win'+(gap===1?'':'s')+' to draw level' :
      table[1].wins===own?.wins?'Tied for first':'You lead by '+(own.wins-table[1].wins);
  }
  const defending=(c.hall||[]).filter(h=>Date.parse(monday)-Date.parse(h.week)===604800000);
  return {title,hint,defending};
}

function hallPanel(c,defending) {
  if(!c.hall) return '';
  const winners=defending.map(x=>esc(x.name)+(x.me?' (you)':'')).join(', ');
  return (winners?'<p>🏆 Reigning champion'+(defending.length>1?'s':'')+' · '+winners+'</p>':'')+
    '<details class="fold"><summary>Hall of Fame</summary>'+
    (c.hall.map(x=>row(x.name+(x.me?' (you)':''),'Week of '+x.week+' · '+x.wins+' win'+(x.wins===1?'':'s'))).join('')||
    '<p>Win the most games by Monday 00:00 UTC to earn the crown. Ties share it.</p>')+
    '<small>Past 12 weeks · current members only</small></details>';
}

function btn(id,label,active=false) {
  return '<button class="btn sm'+(active?' primary':'')+'" data-crew="'+id+'">'+esc(label)+'</button>';
}
function row(name,detail,controls='') {
  return '<div class="row"><span><b>'+esc(name)+'</b><small>'+esc(detail)+'</small></span><span class="ctl">'+controls+'</span></div>';
}
function dailyPanel(data,period) {
  const rows=dailyLeaders(data,period);
  return '<h3>Daily Deal · Friends</h3><div class="btns">'+btn('today','Today',period==='today')+
    btn('yesterday','Yesterday',period==='yesterday')+btn('week','This week',period==='week')+'</div>'+
    (rows.map(x=>row(x.name+(x.me?' (you)':''),period==='week'?x.wins+' wins in '+x.played+' deals':
      x.res==='win'?'Won in '+x.turns+' turns':x.res==='mouse'?'Shiphead · '+x.left+' left':'Safe')).join('')||
      '<p>No shared scores yet.</p>')+
    '<p class="note">Share counted Daily Deal results from this profile with accepted friends under your online name. Weeks start Monday UTC.</p>'+
    (data.sharing?btn('hide','Stop sharing'):btn('share','Share my scores',true));
}
export function showCrews(back,dailyOnly=false) {
  showModal('<div id="crewRoot"><h2>'+(dailyOnly?'Daily Deal':'Private crews')+'</h2><div id="crewBody"></div><p id="crewNote" role="status">Loading…</p><div class="btns">'+btn('back','Back')+btn('list','Refresh')+'</div></div>');
  const root=$('#crewRoot'), body=$('#crewBody'), note=$('#crewNote'), uid=getTransport().uid;
  let period='today', week=true, chosen=null, data, busy=false;
  function draw() {
    let html='';
    if (!dailyOnly) {
      html='<p>Only invited friends can join. Members see each other’s names and crew results.</p>';
      for(const x of data.crews.filter(x=>x.pending)) html+=row(x.name,'From '+x.host,btn('accept:'+x.id,'Join',true)+btn('leave:'+x.id,'Decline'));
      const crews=data.crews.filter(x=>!x.pending), c=crews.find(x=>x.id===chosen)||crews[0];
      if(c) {
        chosen=c.id;
        const contest=championship(c,data.monday,data.today);
        html+='<div class="btns" style="flex-wrap:wrap">'+crews.map(x=>btn('pick:'+x.id,x.name,x.id===chosen)).join('')+'</div>'+
          '<h3>'+esc(c.name)+'</h3><div class="btns">'+btn('weekly','This week',week)+btn('all','All time',!week)+'</div>'+
          (week?'<p><b>'+contest.title+'</b> · '+esc(contest.hint)+'</p>':'')+
          hallPanel(c,contest.defending)+
          '<p class="note">Wins at tables with another crew member since joining. Weeks start Monday UTC.</p>'+
          crewScores(c,week).map(x=>row(x.name+(x.me?' (you)':''),x.wins+' wins · '+x.played+' games')).join('')+
          '<div class="btns">'+btn('play','Challenge crew',true)+btn('send','Share standings')+'</div>'+
          '<small>Challenge invites up to four friends at your table. Sharing includes display names.</small>';
        if(c.owner) {
          html+='<details class="fold"><summary>Invite & manage</summary>'+
            (data.friends.map(f=>{
              const member=c.members.find(x=>x.id===f.id);
              return row(f.name,member?member.pending?'Invited':'Member':'Friend',member?btn('remove:'+f.id,member.pending?'Cancel':'Remove'):btn('invite:'+f.id,'Invite'));
            }).join('')||'<p>Add friends after an online game.</p>')+'</details>';
        }
        html+='<details class="fold"><summary>'+(c.owner?'Disband crew':'Leave crew')+'</summary>'+btn(c.owner?'close':'leave','Confirm')+'</details>';
      }
      html+='<h3>New crew</h3><div class="btns"><input id="crewName" aria-label="Crew name" style="min-width:0;width:55%;font-size:16px" maxlength="16" placeholder="Friday Club">'+btn('create','Create')+'</div>'+btn('online','Find friends');
    }
    body.innerHTML=html+dailyPanel(data,period);
  }
  async function run(action,id) {
    if(action==='back') return typeof back==='function'?back():hideModal();
    if(action==='online') return showOnline();
    if(busy || uid!==getTransport().uid) return;
    const c=data?.crews.find(x=>x.id===chosen);
    if(action==='pick') chosen=id;
    else if(['today','yesterday','week'].includes(action)) period=action;
    else if(['weekly','all'].includes(action)) week=action==='weekly';
    else if(action==='play') {
      const peers=c.members.filter(x=>x.id&&!x.pending&&!x.me).map(x=>x.id).slice(0,4);
      if (!peers.length) {note.textContent='Invite a friend and wait for them to join first.';return;}
      return showOnline({crew:peers});
    } else if(action==='send') {
      const text=c.name+' · Shiphead · '+(week?'This week':'All time')+'\n'+crewScores(c,week).map(x=>x.name+' · '+x.wins+' wins in '+x.played).join('\n')+'\nhttps://playshiphead.com';
      try {if(navigator.share) return await navigator.share({text});}catch(e){if(e.name==='AbortError')return;}
      return copyText(text,root.querySelector('[data-crew="send"]'));
    } else {
      let value=null;
      if(action==='create'){
        value=$('#crewName').value.trim();
        if(!/^[A-Za-z0-9 ]{2,16}$/.test(value)||!Names.check(value).ok){note.textContent='Choose a friendly name with 2 to 16 letters, spaces or numbers.';return;}
      }
      if(action==='share'){
        value=prof().boardId;
        if(!value){note.textContent='Finish a Daily Deal first.';return;}
      }
      busy=true;
      note.textContent='Loading…';
      const peer=['invite','remove'].includes(action);
      try {
        data=await rpc(action,peer?chosen:id||chosen,peer?id:null,value,!dailyOnly);
        if (!root.isConnected) return;
        note.textContent='';
        if(action==='create') chosen=data.crews.find(x=>x.owner&&x.name===value)?.id;
        if(action==='accept') chosen=id;
      } catch(e) {
        note.textContent=e.message;
        if(!data) body.innerHTML=btn('online','Play online');
        return;
      } finally {busy=false;}
    }
    draw();
  }
  root.onclick=e=>{const key=e.target.closest('[data-crew]')?.dataset.crew;if(key) run(...key.split(':'));};
  run('list');
}
