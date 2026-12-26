import Reactions from '../reactions.js';
import CpuChat from '../cpu-chat.js';
import { $, esc } from './dom.js';
import { save, store } from './state.js';
import { SFX } from './audio.js';
import { prof, unlock } from './profile.js';

// ---------- chat and quick reactions: float over the felt, never take space from the cards ----------
// Against the computer the CPUs banter back now and then, so the reactions are part of every game.
let chatOpen = false,
  peekT = null;

const chatOn = () => !!(store.game && store.game.meta && !store.game.meta.tour && store.settings.chat !== false);
const online = () => !!(store.game && store.game.meta && store.game.meta.online);

// CPU banter draws its own random numbers so it can never change the game's.
let seed = (Date.now() ^ 0x2545f491) >>> 0;
const rnd = () => {
  seed = seed + 0x6D2B79F5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const pick = a => a[rnd() * a.length | 0];

// A speech bubble over a player's seat, gone after a few seconds.
function bubble(i, text) {
  const incoming = i > 0 && online() && !store.game.bots?.includes(i);
  const seat = i === 0 || incoming ? $('#lblMe') : $('#lblP' + i),
    t = $('#table');
  if (!seat || !t) return;
  const r = seat.getBoundingClientRect(),
    tr = t.getBoundingClientRect();
  const b = document.createElement('div');
  b.className = 'bubble' + (i === 0 ? ' me' : '');
  t.querySelector('.bubble[data-seat="' + i + '"]')?.remove();
  b.dataset.seat = i;
  b.textContent = text;
  b.style.left = Math.min(tr.width - 70, Math.max(70, r.left - tr.left + r.width / 2)) + 'px';
  if (incoming) {
    // Keep incoming messages in the gap beside the recipient's hand.
    t.querySelector('.bubble.incoming')?.remove();
    b.classList.add('incoming');
    b.style.left = tr.width / 2 + 'px';
    b.style.top = Math.max(tr.height * .6, Math.min(tr.height * .86, r.bottom - tr.top + 22)) + 'px';
    if (store.game.players.length > 2) b.dataset.sender = store.game.players[i].name;
    $('#fx').appendChild(b);
    setTimeout(() => b.remove(), 2800);
    return;
  }
  // The top seat sits against the clipped edge of #fx. Put its bubble below the label.
  const below = r.top - tr.top < 64;
  b.classList.toggle('below', below);
  b.style.top = (below ? r.bottom - tr.top : r.top - tr.top) + 'px';
  b.style.width = 'max-content';
  b.style.maxWidth = Math.max(1, (tr.width - 20) / 1.08) + 'px';
  b.style.boxSizing = 'border-box';
  $('#fx').appendChild(b);
  // Keep the whole bubble on the felt, including its entrance overshoot.
  const edge = Math.ceil(b.offsetWidth * .54) + 6;
  b.style.left = Math.max(edge, Math.min(tr.width - edge, r.left - tr.left + r.width / 2)) + 'px';
  setTimeout(() => b.remove(), 2800);
}

let lastBanter = 0;
function cpuSay(i, lines, chance) {
  if (online() || !chatOn() || i <= 0 || rnd() > chance || Date.now() - lastBanter < 3500) return;
  lastBanter = Date.now();
  const line = pick(lines), game = store.game;
  setTimeout(() => {
    if (store.game !== game || !chatOn() || !game.players[i]) return;
    bubble(i, line);
  }, 500 + rnd() * 600);
}
const cpus = () => store.game.players.filter(p => p.id > 0 && !p.out).map(p => p.id);

// Online, the big moments offer two or three reactions right by the button for a few seconds: one tap to send.
let chipT = null;
function chips(list) {
  if (!chatOn() || chatOpen) return;
  let el = $('#chips');
  if (!el) { el = document.createElement('div'); el.id = 'chips'; $('#table').appendChild(el); }
  el.setAttribute('role','group');
  el.setAttribute('aria-label','Quick reactions');
  const b = $('#chatBtn');
  el.style.top = (parseFloat(b.style.top) || 0) + 4 + 'px';
  el.innerHTML = list.map(t => '<button class="' + (/^\p{Extended_Pictographic}/u.test(t) ? 'e' : 'q') + '" data-e="' + esc(t) + '">' + esc(t) + '</button>').join('');
  el.querySelectorAll('button').forEach(x => x.onclick = () => { el.remove(); chatSend(x.dataset.e); });
  clearTimeout(chipT);
  chipT = setTimeout(() => { if (el.parentNode) el.remove(); }, 4500);
}
function moment(ev) {
  const setback = ev.stung || ev.forced || ev.type === 'pickup' ||
    (ev.type === 'blind' && !ev.success) || ev.skipped != null;
  if ((ev.forced?.count || ev.count || ev.picked || 0) >= 10 && setback) {
    const target = ev.forced?.pi ?? ev.pi;
    return chips(target === 0 ? ['Bugsy','Absolute robbery'] : ['Enjoy those!','Bugsy']);
  }
  if (ev.type === 'follow' && ev.matched)
    return chips(ev.pi === 0 ? ['Plot twist!', '🔥'] : ['Absolute robbery', '👏']);
  if (ev.burned && ev.type === 'blind' && ev.success)
    return chips(ev.pi === 0 ? ['Goodbye!', '🔥'] : ['Plot twist!', '👏']);
  if (ev.skipped != null && ev.pi === 0)
    return chips(['Too slow', '😂']);
  if (ev.type === 'blind' && ev.success) return chips(['Absolute robbery','Nice one']);
  if (setback) {
    const affected = ev.skippedAll || [ev.skipped ?? ev.forced?.pi ?? ev.pi];
    return chips(affected.includes(0) ? ['Bugsy', '😬', 'Ouch'] : ['Bugsy', '😂', 'Unlucky!']);
  }
  if (ev.burned && store.game.roundStats?.[ev.pi]?.biggest >= 10)
    return chips(ev.pi === 0 ? ['Remember me?', '🔥'] : ['Plot twist!', '👏']);
  if (ev.burned && ev.pi !== 0) return chips(['Nice one', '😬']);
  if (!ev.burned && store.game.players.some(p=>!p.out && p.hand.length+p.up.length+p.down.length===1))
    return chips(['No pressure','Bugsy']);
  if (!ev.burned && ev.type === 'play' && ev.count >= 3)
    return chips(ev.pi === 0 ? ['Goodbye!', 'Your go!'] : ['Nice one', '👏']);
  if (!ev.burned && ev.cards?.[0]?.rank === '7')
    return chips(ev.pi === 0 ? ['No pressure', '😬'] : ['Ouch', 'Plot twist!']);
  if (ev.burned) return chips(['🔥', 'Goodbye!']);
}

// CPUs react to the big moments, not every card.
function reactTo(ev) {
  if (!chatOn()) return;
  moment(ev);
  if (online()) {
    const reply = CpuChat.onlineReaction(store.game, ev);
    if (reply && Date.now() - lastBanter >= 3500) {
      lastBanter = Date.now();
      bubble(reply.seat, reply.text);
    }
    return;
  }
  const others = cpus();
  if (!others.length) return;
  const response = CpuChat.reaction(ev);
  if (response) cpuSay(response.seat || pick(others), response.lines, response.chance);
}

// Save the clown for the CPU's own mishaps.
const cpuReplies = ['👍', '😂', '😬', '🔥', '👏', '❤️', '😭', ...Reactions.PHRASES];
function cpuReply(t) {
  const others = cpus();
  if (!others.length) return;
  const lines = t === 'Nice one' ? ['👍', '❤️'] : t === 'Unlucky!' ? ['😬', 'Ouch'] : cpuReplies;
  lastBanter = 0;
  cpuSay(pick(others), lines, .6);
}

function chatSync() {
  const on = chatOn();
  // reactions only, online too: a fixed list means nothing rude can be typed at the table
  $('#chatTextRow').classList.add('hidden');
  $('#chatTitle').textContent = 'React';
  $('#chatBtn').setAttribute('aria-label', 'React');
  $('#chatBtn').classList.toggle('hidden', !on || chatOpen);
  $('#chatPanel').classList.toggle('hidden', !on || !chatOpen);
  if (!on) $('#chatPeek').classList.add('hidden');
}

function chatReset() {
  lastBanter = 0;
  if ($('#chips')) $('#chips').remove();
  clearTimeout(announceTimer);
  $('#reactionStatus').textContent = '';
  document.querySelectorAll('#fx .bubble').forEach(b => b.remove());
  chatOpen = false;
  clearTimeout(peekT);
  $('#chatPeek').classList.add('hidden');
  chatSync();
}

let announceTimer;
function chatIncoming(name, text) {
  if (!chatOn()) return;
  SFX.chat();
  const status = $('#reactionStatus');
  status.textContent = name + ' ' + text;
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => { status.textContent = ''; }, 2800);
}

function chatSend(t) {
  t = String(t || '').trim().slice(0, 40);
  if (!t || !chatOn()) return;
  bubble(0, t);
  unlock('banter');
  // a quick reaction closes the panel so it never sits over your cards
  chatMin();
  if (!online()) cpuReply(t);
  else if (store.remote && store.remote.react) store.remote.react(t);
}

// A reaction from another player at an online table: a bubble next to my hand.
function chatFrom(i, name, text) {
  if (!chatOn()) return;
  bubble(i, text);
  chatIncoming(name, text);
}

function chatOpenIt() {
  const quick = $('#chips');
  if (quick) {
    // Keep the current suggestions available even when Play owns the row.
    quick.className = 'crow';
    $('#chatPanel .ch').after(quick);
    clearTimeout(chipT);
  }
  chatOpen = true;
  $('#chatPeek').classList.add('hidden');
  chatSync();
}

function chatMin() {
  $('#chatPanel #chips')?.remove();
  chatOpen = false;
  chatSync();
}

export function initChat() {
$('#chatBtn').onclick = chatOpenIt;
$('#chatMin').onclick = chatMin;
$('#chatPanel').querySelectorAll('.e, .q').forEach(b => b.onclick = () => chatSend(b.dataset.e));
$('#chatSend').onclick = () => {
  const i = $('#chatIn');
  chatSend(i.value);
  i.value = '';
};
$('#chatIn').addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    chatSend(e.target.value);
    e.target.value = '';
  }
});
}


// First online game: point at the reactions once, after the deal has settled.
function reactHint() {
  const p = prof();
  if (!p || (p.flags && p.flags.reactHint)) return;
  p.flags = p.flags || {};
  p.flags.reactHint = true;
  save();
  const pk = $('#chatPeek');
  pk.innerHTML = 'Tap the chat button to send a reaction';
  pk.classList.remove('hidden');
  clearTimeout(peekT);
  peekT = setTimeout(() => pk.classList.add('hidden'), 5000);
}

export { chatFrom, chatIncoming, chatOn, chatReset, chatSync, reactHint, reactTo };
