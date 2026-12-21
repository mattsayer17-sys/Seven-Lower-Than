import { $, esc } from './dom.js';
import { offlineReview } from './feedback.js';

const disabled = t => offlineReview() && !(t === window.__MS_TRANSPORT && t.testFriends);

const button = (action, label, primary = false) =>
  '<button class="btn sm' + (primary ? ' primary' : '') + '" data-social="' + action + '">' + label + '</button>';

function row(x, controls, status = x.state) {
  return '<div class="row friendRow" data-peer="' + esc(x.id) + '"><span><b>' + esc(x.name) +
    '</b><small' + (status === 'Online' ? ' class="friendLive"' : '') + '>' + esc(status) +
    '</small></span><span class="ctl">' + controls + '</span></div>';
}

function manage(x) {
  if (x.state === 'Requested') return row(x, button('remove','Cancel'));
  if (x.state === 'Request') return row(x, button('accept','Accept',true) + button('remove','Decline'),'Friend request');
  return row(x, button('confirm','Remove'));
}

export async function social(t, action, available, peer, code) {
  const owner = t.uid;
  if (!owner || disabled(t)) throw new Error('Play online first.');
  const r = await t.call({ op:'friends', action, available, peer, code });
  if (owner !== t.uid || r.status !== 200 || !Array.isArray(r.body?.items))
    throw new Error(r.body?.error || 'Friends unavailable. Try again shortly.');
  return r.body;
}

// One heartbeat for the visible screen. Never start guest authentication from Home.
export function watchFriends(t, screen, openInvite, code, identify) {
  const box = $('#friendBox'), modal = $('#modal');
  const home = screen === 'home', lobby = screen === 'lobby', available = !lobby;
  const panel = $('#friendPanel');
  const away = () => {
    if (t.uid && !disabled(t)) t.call({op:'friends',action:'away'}).catch(() => {});
  };
  let timer, expiry, seq = 0, busy = false, seats = [], data, last = '';
  const active = () => box.isConnected && !modal.classList.contains('hidden');
  const note = msg => { if (active() && $('#friendNote')) $('#friendNote').textContent = msg; };
  function draw() {
    if (!active() || !data) return;
    const { hidden, recent, looking } = data;
    const items = data.items.filter(x => !x.stranger);
    const invites = data.items.filter(x => x.invite);
    const requests = items.filter(x => x.state === 'Request');
    const online = items.filter(x => x.state === 'Online');
    let html = invites.map(x => row(x,button('open','Yes, play',true) + button('decline','No thanks') +
      (x.stranger ? button('block','Block') : ''), x.stranger ? 'New player · ' + x.format : 'Friend · Table ' + x.invite)).join('');
    if (looking && !lobby) html += button('stop','Stop new player invites');
    if (home) {
      const detail = $('#hOnline small');
      if (detail) detail.textContent = requests.length ? 'Friend requests · ' + requests.length :
        online.length ? online.length + ' online' : 'Host or join';
    } else if (lobby) {
      const here = seats.filter(x => !x.bot && x.id !== t.uid);
      const add = here.map(x => {
        const found = items.find(y => y.id === x.id);
        if (!found) return row(x,button('request','Add friend'),'At this table');
        return ['Request','Requested'].includes(found.state) ? manage(found) : '';
      }).join('');
      const extras = $('#friendSeats');
      if (extras && extras.innerHTML !== add) extras.innerHTML = add;
      html += hidden ? '<p>Appear offline is on. ' + button('show','Go online') + '</p>' :
        online.filter(x => !here.some(y => y.id === x.id)).map(x =>
          row(x,x.sent ? 'Invited' : button('invite','Invite',true))).join('');
      if (!hidden) html += button('match','Invite a new player');
    } else {
      if (!hidden && !looking) html += button('look','Open to new players · 10 min');
      $('#friendSummary').textContent = 'Friends · ' + online.length + ' online' + (requests.length ? ' · ' + requests.length + ' new' : '');
      const list = items.map(manage).join('') || '<p>Add someone at a shared table or after a game. They’ll need to accept.</p>';
      const contents = '<p>Friends can see when you’re here. Make a table to invite them. Invites last one minute.</p>' +
        button(hidden ? 'show':'hide',hidden ? 'Appear online':'Appear offline') +
        (hidden ? ' · Offline to friends' : '') + list +
        (recent?.length ? '<h3>Recently played</h3>' + recent.map(x => row(x,button('request','Add friend'),'')).join('') : '');
      if (contents !== last) { $('#friendList').innerHTML = contents; last = contents; }
    }
    if (box.dataset.view !== html) { box.innerHTML = html; box.dataset.view = html; }
    clearTimeout(expiry);
    if (invites.length) expiry = setTimeout(() => {
      box.innerHTML = ''; delete box.dataset.view;
      refresh();
    }, Math.min(...invites.map(x => x.seconds)) * 1000);
  }
  async function refresh(action, peer) {
    if (!active() || document.hidden || busy || disabled(t)) return;
    if (!t.uid) {
      if (panel) $('#friendList').textContent = 'Join or make a table to start adding friends.';
      if (panel) box.innerHTML = button('look','Open to new players · 10 min');
      return;
    }
    const n = ++seq;
    clearTimeout(timer);
    busy = !!action;
    const table = data?.items.find(x => x.id === peer && x.invite)?.invite || code;
    try {
      if (action === 'block') {
        const r = await t.call({op:'block',user:peer});
        if (r.status !== 200) throw new Error('Could not block. Please try again.');
        action = 'stop';
      }
      const result = await social(t,action || (panel?.open ? 'list' : 'sync'),available,peer,table);
      if (seq !== n || !active() || document.hidden) return;
      if (action === 'open') return await openInvite(table);
      data = result;
      draw();
      note(action === 'request' ? 'Friend request sent.' : action === 'match' ? 'Invite sent. They have a minute to join.' : '');
    } catch (err) {
      if (n !== seq || !active()) return;
      data = null;
      box.innerHTML = ''; delete box.dataset.view;
      if (panel) { $('#friendList').textContent = 'Couldn’t load friends.'; last = ''; }
      note(action ? err.message : 'Friends unavailable. Reconnecting…');
    } finally {
      if (seq === n) {
        busy = false;
        if (active() && !document.hidden) timer = setTimeout(refresh,action ? 1500 : 7000);
      }
    }
  }
  async function click(e) {
    const b = e.target.closest('[data-social]');
    if (!b || !active() || busy) return;
    const action = b.dataset.social;
    if (action === 'look' && identify) {
      b.disabled = true;
      try { if (!await identify() || !active()) return; }
      catch { note('Could not connect. Try again.'); return; }
      finally { b.disabled = false; }
    }
    if (action === 'confirm') { b.textContent = 'Confirm removal'; b.dataset.social = 'remove'; return; }
    refresh(action,b.closest('[data-peer]')?.dataset.peer);
  }
  const visibility = () => {
    if (!document.hidden) return refresh();
    clearTimeout(timer);
    away();
  };
  const observer = new MutationObserver(() => {
    if (active()) return;
    observer.disconnect();
    if (!document.hidden && (!$('#friendBox') || modal.classList.contains('hidden')) && !$('#olSit')) away();
    clearTimeout(timer); clearTimeout(expiry);
    document.removeEventListener('visibilitychange',visibility);
    modal.removeEventListener('click',click);
  });
  observer.observe(modal,{ childList:true,attributes:true,attributeFilter:['class'] });
  document.addEventListener('visibilitychange',visibility);
  modal.addEventListener('click',click);
  if (panel) panel.ontoggle = () => refresh();
  refresh();
  return players => { seats = players; draw(); };
}
