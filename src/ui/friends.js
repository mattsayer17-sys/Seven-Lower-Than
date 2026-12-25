import { $, esc } from './dom.js';
import { offlineReview } from './feedback.js';

const disabled = t => offlineReview() && !(t === window.__MS_TRANSPORT && t.testFriends);

const button = (action, label, primary = false) =>
  '<button class="btn sm' + (primary ? ' primary' : '') + '" data-social="' + action + '">' + label + '</button>';

// Best of three is a personal scorecard, never a second source of official wins.
// The profile records each match code before the result sheet is rendered.
export function recordDuel(p, g) {
  if (!g?.online || g.stalemate || g.left?.length || g.bots?.length ||
      g.players.length !== 2 || !g.seats?.[1] || !g.matchCode ||
      p?.onlineResults?.[0] !== g.matchCode || ![0,1].includes(g.finished?.[0])) return;
  const h = p.h2h['h:' + g.seats[1]];
  if (!h) return;
  const previous = h.duel;
  if (previous?.code === g.matchCode) return previous;
  const reset = !previous || previous.w === 2 || previous.l === 2;
  const won = g.finished[0] === 0;
  const w = (reset ? 0 : previous.w) + Number(won);
  const l = (reset ? 0 : previous.l) + Number(!won);
  h.duel = { code:g.matchCode, w, l,
    setsWon:(previous?.setsWon || 0) + Number(w === 2),
    setsLost:(previous?.setsLost || 0) + Number(l === 2) };
  return h.duel;
}

function row(x, controls, status = x.state, h) {
  const d = h?.duel;
  const score = h && (h.w || h.l) ? '<small>You ' + Number(h.w) + ' · ' + Number(h.l) + ' them' +
    (d ? '<br>1v1 ' + (d.w === 2 || d.l === 2 ? 'sets ' + Number(d.setsWon) + '–' + Number(d.setsLost) :
      'set ' + Number(d.w) + '–' + Number(d.l) + (d.w === d.l ? ' · Decider' : '')) : '') + '</small>' : '';
  return '<div class="row friendRow" data-peer="' + esc(x.id) + '"><span><b>' + esc(x.name) +
    '</b><small' + (status === 'Online' ? ' class="friendLive"' : '') + '>' + esc(status) +
    '</small>' + score + '</span><span class="ctl">' + controls + '</span></div>';
}

function formatName(format) {
  return format === 'extreme' ? 'Extreme' : format === 'classic' ? 'Classic' : 'House Rules';
}

function invitation(x) {
  return '<div class="gameInvite" data-peer="' + esc(x.id) + '">' +
    '<div class="inviteLabel">Game invitation</div>' +
    '<div class="inviteHeading"><b>' + esc(x.name) + '</b>' +
    '<span role="timer" aria-live="off"></span></div>' +
    '<div class="inviteDetails">' + (x.stranger ? 'New player' : 'Friend') +
    ' · <strong>' + (x.format ? formatName(x.format) : 'Loading rules…') + '</strong></div>' +
    '<div class="inviteChoices">' + button('open','Yes, play',true) + button('decline','No thanks') + '</div>' +
    (x.stranger ? '<div class="inviteSafety">' + button('block','Block') + '</div>' : '') + '</div>';
}

function requestChoices() {
  return '<div class="inviteChoices">' + button('accept','Accept',true) + button('remove','Decline') + '</div>';
}

function requestCard(x) {
  return '<div class="gameInvite friendRequest" data-peer="' + esc(x.id) + '">' +
    '<div class="inviteHeading"><b>' + esc(x.name) + ' wants to be friends</b></div>' +
    '<div class="inviteDetails">Friends can see when you’re online and invite you to play.</div>' + requestChoices() + '</div>';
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
export function watchFriends(t, screen, openInvite, code, identify, scores = {}) {
  const box = $('#friendBox'), modal = $('#modal');
  const home = screen === 'home', lobby = screen === 'lobby', available = !lobby;
  const panel = $('#friendPanel');
  const detail = home && $('#hOnline small');
  const defaultDetail = detail?.textContent;
  function resetHome() {
    if (!detail) return;
    detail.textContent = defaultDetail;
    detail.parentElement.classList.remove('friendsHere');
  }
  const away = () => {
    if (t.uid && !disabled(t)) t.call({op:'friends',action:'away'}).catch(() => {});
  };
  let timer, expiry, seq = 0, busy = false, seats = [], data, last = '', noticeUntil = 0;
  const formats = new Map();
  // A table can switch formats while the invitation is open. Peek once per sync.
  async function showFormat(x, label) {
    if (!formats.has(x.invite)) {
      formats.set(x.invite, t.call({op:'peek',code:x.invite}).then(r =>
        r.status === 200 && r.body?.rules ? formatName(r.body.rules.format) : null
      ).catch(() => null));
    }
    const pending = formats.get(x.invite);
    const name = await pending;
    if (formats.get(x.invite) !== pending) return;
    if (!name) formats.delete(x.invite);
    if (active() && label.isConnected) label.textContent = name || 'Rules unavailable';
  }
  const active = () => box.isConnected && !modal.classList.contains('hidden');
  const note = msg => { if (active() && $('#friendNote')) $('#friendNote').textContent = msg; };
  const sentControls = x => 'Invited' + (x.sentCode ? ' ' + button('cancel_invite','Cancel') : '');
  const pending = x => 'Table ' + (x.sentCode || code || '') + ' · ' + Math.max(0,Math.ceil(x.seconds / 60)) + ' min left';
  function draw() {
    if (!active() || !data) return;
    const { hidden, recent, looking } = data;
    const items = data.items.filter(x => !x.stranger);
    const invites = data.items.filter(x => x.invite && x.until > Date.now());
    const requests = items.filter(x => x.state === 'Request');
    const sent = items.filter(x => x.state === 'Requested');
    const friends = items.filter(x => !['Request','Requested'].includes(x.state));
    const online = items.filter(x => x.state === 'Online');
    const incoming = invites.map(invitation).join('');
    const inbox = lobby && $('#lobbyInbox');
    if (inbox && inbox.dataset.view !== incoming) {
      inbox.innerHTML = incoming + (incoming ? '<p class="note">Accepting leaves this table.</p>' : '');
      inbox.dataset.view = incoming;
    }
    let html = inbox ? '' : incoming;
    if (!home && !lobby) html += friends.filter(x=>x.sent).map(x=>row(x,sentControls(x),pending(x))).join('');
    if (looking && !lobby) html += button('stop','Stop new player invites');
    if (!lobby) html += requests.map(requestCard).join('');
    if (home) {
      const waiting = friends.filter(x=>x.sent);
      if (detail) {
        detail.parentElement.classList.toggle('friendsHere', invites.length > 0 || online.length > 0);
        const summary = invites.length ? invites.length + (invites.length === 1 ? ' invitation' : ' invitations') :
          waiting.length ? 'Waiting for ' + waiting[0].name + (waiting.length>1?' + '+(waiting.length-1):'') :
          online.length ? online.length + (online.length === 1 ? ' friend online' : ' friends online') : 'Invite a friend or join by code';
        if (detail.textContent !== summary) detail.textContent = summary;
      }
    } else if (lobby) {
      const here = seats.filter(x => !x.bot && x.id !== t.uid);
      modal.querySelectorAll('.seatFriend').forEach(slot => {
        const found = items.find(y => y.id === slot.dataset.peer);
        const controls = !found ? button('request','Add friend') :
          found.state === 'Request' ? '<small>Wants to be friends</small>' + requestChoices() :
          found.state === 'Requested' ? '<small>Request sent</small>' + button('cancel_request','Cancel') : '<small>Friends ✓</small>';
        if (slot.dataset.view !== controls) { slot.innerHTML = controls; slot.dataset.view = controls; }
      });
      html += hidden ? '<p>Appear offline is on. ' + button('show','Go online') + '</p>' :
        friends.filter(x => !x.invite && !here.some(y => y.id === x.id)).map(x =>
          row(x,x.sent ? sentControls(x) : button('invite','Invite',true), x.sent ? pending(x) : x.state)).join('');
      if (!hidden) html += button('match','Invite a new player');
    } else {
      const quick = $('#onlineFriends');
      const availableFriends = friends.filter(x => !x.sent && !x.invite).sort((a,b)=>
        Number(b.state==='Online')-Number(a.state==='Online') ||
        (scores['h:'+b.id]?.at || 0)-(scores['h:'+a.id]?.at || 0));
      const start = $('#friendStart');
      if (start) {
        start.hidden = !!(friends.length || invites.length || requests.length) && !hidden;
        start.textContent = hidden ? 'You appear offline. Change visibility in Add & manage friends.' :
          'Share your table link, then tap Add friend next to their name for one-tap invites next time.';
      }
      const rows = hidden || !availableFriends.length ? '' : '<h3>Invite a friend</h3>' +
        availableFriends.map(x=>row(x,x.sent ? 'Invited' :
          '<button class="btn sm primary" data-quick-invite>Invite</button>',x.state,scores['h:' + x.id])).join('');
      if (quick && quick.dataset.view !== rows) { quick.innerHTML = rows; quick.dataset.view = rows; }
      const newPlayers = $('#newPlayers');
      const look = hidden || looking ? '' : button('look','Open to new players · 10 min');
      if (newPlayers && newPlayers.dataset.view !== look) {
        newPlayers.innerHTML = look;
        newPlayers.dataset.view = look;
      }
      $('#friendSummary').textContent = 'Add & manage friends' + (online.length ? ' · ' + online.length + ' online' : '');
      const contents = (sent.length ? '<h3>Sent requests</h3>' + sent.map(x=>row(x,button('cancel_request','Cancel'),'Waiting for a reply')).join('') : '') +
        (recent?.length ? '<h3>Recently played</h3>' + recent.map(x => row(x,button('request','Add friend'),'')).join('') : '') +
        (friends.length ? '<h3>My friends</h3>' + friends.map(x=>row(x,button('confirm','Remove'),x.state,scores['h:' + x.id])).join('') +
          '<p>Friends can accept for five minutes, even if they’re offline now.</p>' : '<p>Tap Add friend next to a player at your table or in Recently played. They’ll need to accept.</p>') +
        '<h3>My visibility</h3><p>' + (hidden ? 'You appear offline to friends.' : 'Friends can see when you’re online.') + '</p>' +
        button(hidden ? 'show':'hide',hidden ? 'Appear online':'Appear offline');
      if (contents !== last) { $('#friendList').innerHTML = contents; last = contents; }
    }
    if (box.dataset.view !== html) { box.innerHTML = html; box.dataset.view = html; }
    for (const key of formats.keys()) if (!invites.some(x => x.invite === key)) formats.delete(key);
    const cards = (inbox || box).querySelectorAll('.gameInvite:not(.friendRequest)');
    cards.forEach((card,i) => {
      if (!invites[i].format) showFormat(invites[i],card.querySelector('strong'));
    });
    clearTimeout(expiry);
    function tick() {
      if (!active() || !data || document.hidden) return;
      const now = Date.now();
      if (invites.some(x => x.until <= now)) return draw();
      cards.forEach((card,i) => {
        const seconds = Math.ceil((invites[i].until - now) / 1000);
        card.querySelector('[role=timer]').textContent = seconds >= 60 ? Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0') + ' left' : seconds + 's left';
      });
      expiry = setTimeout(tick,Math.min(...invites.map(x => (x.until - now - 1) % 1000 + 1)));
    }
    if (invites.length) tick();
  }
  async function refresh(action, peer) {
    if (!active() || document.hidden || busy || disabled(t)) return;
    if (!t.uid) {
      if (home && data) {
        data = null;
        box.innerHTML = '';
        delete box.dataset.view;
        resetHome();
      }
      if (panel) $('#friendList').textContent = 'Join or make a table to start adding friends.';
      if (panel && $('#newPlayers')) $('#newPlayers').innerHTML = button('look','Open to new players · 10 min');
      return;
    }
    const n = ++seq;
    clearTimeout(timer);
    busy = !!action;
    const person = data?.items.find(x => x.id === peer);
    const table = action === 'cancel_invite' ? person?.sentCode : person?.invite || code;
    const name = person?.name || seats.find(x=>x.id===peer)?.name || data?.recent?.find(x=>x.id===peer)?.name;
    const blocking = action === 'block';
    try {
      if (action === 'block') {
        const r = await t.call({op:'block',user:peer});
        if (r.status !== 200) throw new Error('Could not block. Please try again.');
        action = 'stop';
      }
      const result = await social(t,action || (panel?.open ? 'list' : 'sync'),available,peer,table);
      if (seq !== n || !active() || document.hidden) return;
      if (action === 'open') return await openInvite(table);
      if (panel?.open && action && data?.recent) {
        result.recent = data.recent.filter(x=>!result.items.some(y=>y.id===x.id));
      }
      const ended = data?.items.filter(x=>x.sent && !result.items.some(y=>y.id===x.id && y.sent) && !seats.some(s=>s.id===x.id)) || [];
      formats.clear();
      data = result;
      const now = Date.now();
      for (const item of data.items) if (item.invite) item.until = now + item.seconds * 1000;
      draw();
      const updated = result.items.find(x=>x.id===peer);
      const message = blocking ? 'Player blocked. New player invites stopped.' :
        action === 'accept' ? (updated && !['Request','Requested'].includes(updated.state) ? 'You and ' + name + ' are now friends.' : 'This request is no longer available.') :
        action === 'cancel_request' ? (updated ? 'Request changed. Check your friends list.' : 'Friend request cancelled.') :
        action === 'remove' ? (person?.state === 'Request' ? 'Friend request declined.' : person?.state === 'Requested' ? 'Friend request cancelled.' : 'Friend removed.') :
        action === 'request' ? (updated?.state === 'Requested' ? 'Friend request sent to ' + name + '.' : 'Check your friend requests.') :
        action === 'decline' ? (result.looking ? 'Invite declined. Still open to new players.' : 'Game invite declined.') :
        action === 'cancel_invite' ? 'Invitation cancelled.' :
        action === 'match' ? 'Invite sent. They have a minute to join.' :
        action === 'invite' ? (updated?.invite ? 'They invited you first. Check your inbox above.' : 'Invite sent. They have five minutes to join.') : '';
      if (action || ended.length || Date.now() >= noticeUntil) {
        const update = message || (ended.length ? 'Invitation no longer pending for ' + ended.map(x=>x.name).join(', ') + '.' : '');
        note(update);
        noticeUntil = update ? Date.now() + 4000 : 0;
      }
    } catch (err) {
      if (n !== seq || !active()) return;
      if (!action) {
        data = null;
        resetHome();
        modal.querySelectorAll('.seatFriend').forEach(slot=>{ slot.innerHTML=''; delete slot.dataset.view; });
        box.innerHTML = ''; delete box.dataset.view;
        if (lobby && $('#lobbyInbox')) { $('#lobbyInbox').innerHTML=''; delete $('#lobbyInbox').dataset.view; }
        if (panel && $('#onlineFriends')) { $('#onlineFriends').innerHTML = ''; delete $('#onlineFriends').dataset.view; }
        if (panel) { $('#friendList').textContent = 'Couldn’t load friends.'; last = ''; }
      }
      noticeUntil = Date.now()+4000;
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
    let action = b.dataset.social;
    if (action === 'block') {
      const safety = b.parentElement;
      safety.innerHTML = '<span>Block this player and stop new player invites?</span>' +
        button('cancelBlock','Cancel') + button('confirmBlock','Block player');
      safety.querySelector('button').focus({preventScroll:true});
      return;
    }
    if (action === 'cancelBlock') {
      const safety = b.parentElement;
      safety.innerHTML = button('block','Block');
      safety.querySelector('button').focus({preventScroll:true});
      return;
    }
    if (action === 'confirmBlock') action = 'block';
    if (action === 'look' && identify) {
      b.disabled = true;
      try { if (!await identify() || !active()) return; }
      catch { note('Could not connect. Try again.'); return; }
      finally { b.disabled = false; }
    }
    if (action === 'confirm') { b.textContent = 'Confirm removal'; b.dataset.social = 'remove'; return; }
    const label = b.textContent;
    b.disabled = true;
    b.textContent = action === 'open' ? 'Joining…' : 'Please wait…';
    try { await refresh(action,b.closest('[data-peer]')?.dataset.peer); }
    finally { if (b.isConnected) { b.disabled = false; b.textContent = label; } }
  }
  const visibility = () => {
    if (!document.hidden) {
      if (t.uid) draw();
      return refresh();
    }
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
