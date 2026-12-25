import { houseMark, backURI } from './deck-art.mjs';
import { prof, voyage, treasure, treasureSummary, secretsHTML } from './profile.js';
import { showModal, hideModal } from './sheets.js';
import { $, esc } from './dom.js';
import { save } from './state.js';
import { backupSoon } from './saveprogress.js';

const item = (id,name,xp,...colors) => ({id,name,xp,colors});
const inventory = {
  deck: [
    item('base','Settings',0,'#13224a','#c9a56a','#f3ecdc'),
    item('tide','High Tide',10,'#053454','#75ffec','#42b5cb'),
    item('ruby','Red Sky',120,'#550626','#ffdb93','#ff8063'),
    item('eclipse','Eclipse',500,'#23174b','#f6ccff','#aa77ef'),
    item('royal','Royal Ace',1200,'#101628','#ffe49f','#db9b39'),
    {...item('moon','Moonwake',0,'#081b41','#fff3aa','#76d7e2'),day:7},
    item('captain','Black Pearl',null,'#10131a','#fff1c8','#d99040')
  ],
  felt: [
    item('base','Settings',0,'#1c7050','#10503a','#082d21'),
    item('lagoon','Lagoon',30,'#157178','#08464d','#03272e'),
    item('dusk','Dusk',180,'#654078','#422965','#1d163b'),
    item('storm','Squall',750,'#41566e','#223852','#0c192b'),
    item('captain','Cognac',null,'#83402a','#522314','#25100c')
  ],
  win: [
    item('classic','Classic',0,'#ffe6ad','#fff7d9','#da9d47'),
    item('aurora','Aurora',60,'#7fffe1','#89c3ff','#d484ff'),
    {...item('glass','Sea Glass',0,'#3ff3c0','#cffbff','#28b5db'),day:3},
    item('sunburst','Sunburst',300,'#ff8553','#ffe684','#ff77aa')
  ]
};
const labels = {deck:'Decks',felt:'Tables',win:'Win celebrations'};
const earned = Object.values(inventory).flat().filter(x=>x.xp>0).sort((a,b)=>a.xp-b.xp);
let owned=false, price='', pending=false, checked=false;
export function newRewards(from,to) {
  return earned.filter(x=>x.xp>from && x.xp<=to).map(x=>x.name);
}
export function collectionSummary() {
  const xp=voyage(prof()).xp;
  const next=earned.find(x=>x.xp>xp);
  const steps=treasure?.(prof())?.steps;
  if (steps>=5) return treasureSummary(prof());
  return next ? (next.xp-xp)+' XP to '+next.name : 'All '+earned.length+' rewards earned';
}
const eligible=(x,xp)=>x.day ? treasure(prof()).best>=x.day : x.xp===null ? owned : x.xp<=xp;
export function selected(kind) {
  const p=prof(), list=inventory[kind];
  return list.find(x=>x.id===p?.flags?.collection?.[kind] && eligible(x,voyage(p).xp)) || list[0];
}
export const celebration=()=>selected('win');

function artwork(x) {
  if (x.id==='base') return backURI('shiphead');
  const [bg,ink,trim]=x.colors;
  const pattern=x.id==='tide' ? 'M0 6Q3 1 6 6T12 6' : x.id==='eclipse' ? 'M0 6A6 6 0 1 1 12 6A6 6 0 1 1 0 6' : 'M6 0L12 6 6 12 0 6Z';
  const mark=({moon:'☾',tide:'⚓',ruby:'♦',eclipse:'☾',royal:'♠',captain:'♛'})[x.id] || 'SH';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
    <defs><pattern id="tiles" width="12" height="12" patternUnits="userSpaceOnUse"><path d="${pattern}" fill="none" stroke="${trim}" opacity=".5"/></pattern></defs>
    <rect width="100" height="140" rx="9" fill="${bg}"/><rect x="5" y="5" width="90" height="130" rx="6" fill="url(#tiles)" stroke="${ink}" stroke-width="2"/>
    <rect x="9" y="9" width="82" height="122" rx="4" fill="none" stroke="${trim}"/>
    <path d="M50 21L84 70 50 119 16 70Z" fill="${bg}" stroke="${ink}" stroke-width="2"/>
    <circle cx="50" cy="70" r="25" fill="${bg}" stroke="${trim}"/>
    <circle cx="50" cy="70" r="28" fill="none" stroke="${ink}" stroke-dasharray="1 3"/>
    ${houseMark(ink,'#fff8e4')}
    <g text-anchor="middle" font-family="serif" font-size="15" fill="${ink}">
      <text x="50" y="25">${mark}︎</text>
      <text x="50" y="25" transform="rotate(180 50 70)">${mark}︎</text>
    </g></svg>`;
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'")';
}
export function applyCollection() {
  if (!prof() || typeof document==='undefined') return;
  let style=document.getElementById('collectionStyle');
  if (!style) {
    style=document.createElement('style');
    style.id='collectionStyle';
    document.head.append(style);
  }
  const deck=selected('deck'), felt=selected('felt');
  style.textContent=(deck.id==='base'?'':'#table,.club{--backimg:'+artwork(deck)+'!important}')+
    (felt.id==='base'?'':'#table{'+felt.colors.map((c,i)=>'--f'+(i+1)+':'+c+'!important').join(';')+'}');
  if (!checked && !pending && window.Capacitor?.Plugins?.ShipNative?.captainPack) {
    checked=true;
    void requestPack('check');
  }
}
export function equip(kind,id) {
  const p=prof(), x=inventory[kind]?.find(y=>y.id===id);
  if (!x || !p || !eligible(x,voyage(p).xp)) return false;
  p.flags ||= {};
  p.flags.collection={...p.flags.collection,[kind]:id};
  save();
  backupSoon();
  applyCollection();
  return true;
}

async function requestPack(action) {
  if (pending) return;
  pending=true;
  let note='';
  try {
    const result=await window.Capacitor.Plugins.ShipNative.captainPack({action});
    owned=result.owned===true;
    price=typeof result.price==='string' ? result.price : '';
    applyCollection();
    if (action!=='check') note=owned?'Captain’s Pack unlocked. Choose your styles above.':
      action==='restore'?'No active purchase found.':'Purchase not completed.';
  } catch {
    if (action!=='check') note='Could not confirm your purchase. Try Restore.';
  } finally {
    pending=false;
    if ($('#collectionItems')) paint(note);
  }
}
function preview(k,x) {
  const [a,b,c]=x.colors;
  const bg=k==='deck' ? artwork(x)+' center / contain no-repeat' : k==='felt' ?
    'radial-gradient(ellipse,'+a+','+b+','+c+')' :
    'repeating-conic-gradient('+a+' 0deg 8deg,transparent 8deg 18deg,'+b+' 18deg 24deg,transparent 24deg 36deg,'+c+' 36deg 40deg,transparent 40deg 50deg)';
  return '<span aria-hidden="true" style="display:block;margin:4px auto 8px;width:'+(k==='felt'?72:46)+'px;height:'+(k==='deck'?64:44)+'px;border-radius:50%;background:'+esc(bg)+';'+(k==='deck'?'border-radius:5px':'')+'"></span>';
}
function paint(note='') {
  const xp=voyage(prof()).xp;
  $('#collectionItems').innerHTML=Object.entries(inventory).map(([kind,list])=>{
    const current=selected(kind);
    return '<h3>'+labels[kind]+'</h3><div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px">'+
      list.filter(x=>x.xp!==null || owned).map(x=>{
        const on=x===current, locked=!eligible(x,xp);
        return '<button data-collect="'+kind+'" data-item="'+x.id+'" aria-pressed="'+on+'" '+(locked?'disabled':'')+
          ' style="padding:6px 2px;border:1px solid '+(on?'var(--brass2)':'#415980')+';border-radius:12px;background:'+(on?'#243d64':'#101e39')+';color:var(--bone);font:inherit;font-size:13px">'+
          preview(kind,x)+'<b>'+x.name+'</b><small style="display:block;color:var(--brass2);margin-top:3px">'+
          (on?'Equipped':locked?(x.day?'Trail day '+x.day:(x.xp-xp)+' XP left'):'Equip')+'</small></button>';
      }).join('')+'</div>';
  }).join('');
  document.querySelectorAll('[data-collect]').forEach(b=>b.onclick=()=>{
    if (equip(b.dataset.collect,b.dataset.item)) {
      paint(selected(b.dataset.collect).name+' equipped');
      $('[data-collect="'+b.dataset.collect+'"][aria-pressed="true"]').focus({preventScroll:true});
    }
  });
  const pack=$('#captainShop');
  pack.innerHTML=price && !owned ? '<h3>Captain’s Pack</h3><div style="display:flex;align-items:center">'+preview('deck',inventory.deck.at(-1))+preview('felt',inventory.felt.at(-1))+'</div><p>Black Pearl deck and Cognac table. One-time purchase, cosmetic only.</p><div class="btns"><button class="btn primary" id="buyPack">Buy for '+esc(price)+'</button><button class="btn" id="restorePack">Restore</button></div>' : owned ? '<p>Captain’s Pack owned</p>' : '';
  for (const action of ['buy','restore']) {
    const b=$('#'+action+'Pack');
    if (b) {
      b.disabled=pending;
      b.onclick=()=>{ if (!pending) { void requestPack(action); paint('Checking purchase…'); } };
    }
  }
  $('#collectionNote').textContent=note;
}
function trailHTML(p) {
  const {steps,best,chests}=treasure(p);
  const track=Array.from({length:7},(_,i)=>
    '<span style="flex:1;border-radius:8px;padding:5px 0;text-align:center;background:'+
    (i<steps?'#74e7d2;color:#0b2144':'#23395b;color:#cbd9ec')+'">'+(i+1)+'</span>').join('');
  return '<section style="background:#101e39;padding:12px;border-radius:14px"><b>'+treasureSummary(p)+
    '</b><div aria-hidden="true" style="display:flex;gap:5px;margin:8px 0">'+track+'</div>'+
    '<small>Finish the Daily Deal, win or lose. One missed day in seven is free.</small>'+
    '<details class="fold"><summary>Trail rewards · '+chests+' chests opened</summary>'+
    '<p class="note">Day 1 includes the regular 5 XP. Days 2, 4 and 6 add 5, 10 and 15 XP. Day 7 adds 25 XP and starts a new trail tomorrow.</p>'+
    ['Sea Glass celebration','Wayfinder badge','Moonwake deck'].map((title,i)=>{
      const day=3+2*i;
      return '<div class="row"><span>'+title+'</span><b>'+(best>=day?'Earned':'Day '+day)+'</b></div>';
    }).join('')+'</details></section>'+secretsHTML(p);
}
export function showCollection(back) {
  showModal('<div class="phead"><h2>Collection</h2><button class="btn" id="pClose">Back</button></div><p>'+voyage(prof()).xp+' XP · '+collectionSummary()+'</p><p class="note">Earn 10 XP per counted game, 10 extra for a win and 5 extra for a Daily Deal. The Solo Cup adds up to 30 XP daily. Play now to enter.</p>'+trailHTML(prof())+'<div id="collectionItems" ></div><div id="captainShop"></div><div id="collectionNote" role="status"></div>');
  $('#pClose').onclick=typeof back==='function'?back:hideModal;
  paint();
  if (window.Capacitor?.Plugins?.ShipNative?.captainPack && !pending) void requestPack('check');
}
