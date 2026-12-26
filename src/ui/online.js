import { lockStamp } from './lockstamp.js';
import { carryReplay, rememberPlay } from './last-card.js';
import { backupSoon } from './saveprogress.js';
import { anonId, offlineReview, pauseUploads, resumeUploads } from './feedback.js';
// Online play: the lobby (make or join a table by code), then the game itself.
// The server owns the game. This file keeps a shadow of it on screen (see src/online.js) and sends my moves.
import Shed from '../engine.js';
import Online from '../online.js';
import Net from '../net.js';
import Table from '../table.js';
import { formatInfo, formats } from './formats.js';
import Meta from '../rules-meta.js';
import CFG from '../online-config.js';
import Reactions from '../reactions.js';
import Names from '../names.js';
import { $, esc } from './dom.js';
import { social, watchFriends } from './friends.js';
import { FAST, later, save, store, who } from './state.js';
import { AVATARS, avHTML, prof, unlock, updateStats } from './profile.js';
import { hideModal, showModal } from './sheets.js';
import { showHome } from './home.js';
import { countRules } from './tablerules.js';
import { hideWelcome } from './welcome.js';
import { advance, afterAction, clearsPile, newGame } from './flow.js';
import { hint, refreshStatus, render, setMsg } from './render.js';
import { adoptElements, rekeyCard } from './cards.js';
import { chatFrom, chatOn, reactHint } from './chat.js';
import { finalFlip, isFinalFlip } from './reveal.js';
import { fillChange, proposeHTML, readChange, voteCard } from './vote.js';
import qrcode from 'qrcode-generator';
import { askForPush, isNative, plugin } from './native.js';

// ---------- invites: a link that opens straight into the table, sent by WhatsApp, the share sheet, a copy or a QR code ----------
import { referral, shareTable } from './feedback.js';
const SITE = 'https://playshiphead.com/'; // invite links: the real domain, also the iPhone app's universal-link domain
function inviteLink(code) {
  const web = /^https?:$/.test(location.protocol) && !/localhost|127\.0\.0\.1/.test(location.hostname);
  return (web ? location.origin + location.pathname : SITE) + '?join=' + encodeURIComponent(code) + '&ref=' + referral(code);
}
const inviteText = code => 'Join my Shiphead table. Tap to sit down: ' + inviteLink(code) + ' (code ' + code + ')';
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  return q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
}
function inviteHTML(code) {
  const nativeShare = isNative() && plugin('ShipNative')?.shareInvite;
  return '<div class="invite">' + (nativeShare
    ? '<button class="btn wa" id="olWa">Share via WhatsApp or Messages</button>'
    : '<a class="btn wa" id="olWa" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(inviteText(code)) + '">WhatsApp</a>' +
    '<a class="btn" id="olSms" href="sms:&amp;body=' + encodeURIComponent(inviteText(code)) + '">Messages</a>' +
    (navigator.share ? '<button class="btn" id="olShare">Share</button>' : '')) +
    '<button class="btn" id="olCopy">Copy link</button><button class="btn" id="olQr" aria-expanded="false">QR code</button></div>' +
    '<div id="olQrBox" class="qrbox hidden" aria-label="QR code for the invite link"></div>';
}
function wireInvite(code) {
  const wa = $('#olWa');
  if (wa?.tagName === 'BUTTON') wa.onclick = async () => {
    wa.disabled = true;
    try { await plugin('ShipNative').shareInvite({ text: inviteText(code) }); }
    catch { $('#olNote').textContent = 'Sharing unavailable. Use Copy link instead.'; }
    finally { wa.disabled = false; }
  };
  for (const id of ['olWa','olShare','olCopy','olQr','olSms']) document.getElementById(id)?.addEventListener('click',()=>shareTable(code));
  const sh = $('#olShare');
  if (sh) sh.onclick = () => navigator.share({ title: 'Shiphead', text: 'Join my Shiphead table (code ' + code + ')', url: inviteLink(code) }).catch(() => {});
  const copy = $('#olCopy');
  copy.onclick = async () => {
    const url = inviteLink(code);
    try {
      await navigator.clipboard.writeText(url);
      copy.textContent = 'Copied';
    } catch {
      if (!copy.isConnected) return;
      const field = $('#olUrl') || document.createElement('input');
      field.id = 'olUrl';
      field.readOnly = true;
      field.setAttribute('aria-label', 'Select and copy invite link');
      field.value = url;
      copy.parentElement.after(field);
      field.focus();
      field.select();
      copy.textContent = 'Select link';
      return;
    }
    setTimeout(() => { copy.textContent = 'Copy link'; }, 1500);
  };
  $('#olQr').onclick = () => {
    const box = $('#olQrBox'), open = box.classList.toggle('hidden') === false;
    $('#olQr').setAttribute('aria-expanded', String(open));
    if (open && !box.innerHTML) box.innerHTML = qrSvg(inviteLink(code)) + '<small>Scan with a phone camera to join</small>';
  };
}


const POLL = FAST ? 40 : 1300;
const IDLE_MS = 91 * 1000; // matches the server's 90s, plus a second for clocks
// After a move lands, how long before the computer makes the next one: long enough for that move's effect to play out
// (burns and big pick-ups run longest, see docs/STATE.md Pacing).
const botPause = ev => {
  if (!ev) return 1100;
  const n = ev.type === 'pickup' ? ev.count : ev.picked || 0;
  if (n >= 10) return 3000;
  if (ev.burned) return 2500;
  if (n > 1 || ev.stung) return 1700;
  return 1100;
};
let transport = null;

// Keep the widget mounted while Turnstile decides whether it needs a tap.
// Promoting its dialog to the top layer leaves the live iframe in place.
function turnstileToken() {
  const web = /^https?:$/.test(location.protocol) && !/^(capacitor|ionic)$/i.test(location.hostname);
  return new Promise((resolve, reject) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'securityCheck';
    dialog.setAttribute('aria-label', 'Security check');
    dialog.innerHTML = '<strong>Complete the security check</strong><button class="btn" type="button">Cancel</button>';
    const cancel = dialog.querySelector('button');
    const box = document.createElement(web ? 'div' : 'iframe');
    box.title = 'Security check';
    let done = false, widget;
    const finish = (token, message = 'Security check failed. Please try again.') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      if (dialog.open) dialog.close();
      dialog.remove();
      if (token) resolve(token);
      else reject(Object.assign(new Error(message), { code: 'SECURITY_CHECK' }));
      if (widget != null) window.turnstile.remove?.(widget);
    };
    const timeout = () => finish(null, 'Security check timed out. Please try again.');
    let timer = setTimeout(timeout, 20000);
    const show = () => {
      if (done || dialog.open) return;
      clearTimeout(timer);
      timer = setTimeout(timeout, 90000);
      dialog.showModal();
    };
    cancel.onclick = dialog.oncancel = () => finish(null, 'Security check cancelled. Try again when ready.');
    const onMsg = e => {
      if (e.source !== box.contentWindow || e.origin !== 'https://playshiphead.com' || !e.data?.shTurnstile) return;
      if (e.data.shTurnstile === 'ok') finish(e.data.token);
      else if (e.data.shTurnstile === 'show') show();
      else finish();
    };
    if (!web) {
      window.addEventListener('message', onMsg);
      box.src = 'https://playshiphead.com/ts';
    }
    dialog.insertBefore(box, cancel);
    document.body.appendChild(dialog);
    if (!web) return;
    const go = () => {
      if (done) return;
      try {
        widget = window.turnstile.render(box, {
          sitekey: CFG.turnstile, appearance: 'interaction-only',
          callback: token => finish(token),
          'before-interactive-callback': show,
          'error-callback': () => finish(),
        });
      } catch { finish(); }
    };
    if (window.turnstile) return go();
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    s.async = true;
    s.onload = go;
    s.onerror = () => finish();
    document.head.appendChild(s);
  });
}

function getTransport() {
  if (window.__MS_TRANSPORT) return window.__MS_TRANSPORT;
  if (!transport) {
    let kv;
    try { kv = window.localStorage; kv.getItem('x'); } catch (e) { kv = null; }
    transport = Net.supabaseTransport(CFG.turnstile ? Object.assign({}, CFG, { captcha: turnstileToken }) : CFG, kv);
  }
  return transport;
}

// Head to head against these people, from the server, so both phones show the same score.
// Never signs anyone in: with no online session on this device there is nothing to fetch.
async function fetchRivals(uids) {
  const t = getTransport();
  uids = (uids || []).filter(Boolean);
  if (!t.uid || !uids.length) return null;
  try { const r = await t.call({ op: 'h2h', with: uids }); return r.status === 200 && r.body.h2h ? r.body.h2h : null; } catch (e) { return null; }
}

export async function syncRecordOwnership() {
  const t = getTransport();
  if (!t.uid || !t.linked || offlineReview()) return;
  await localRecords(t, t.uid);
}

function localRecords(t, owner) {
  const boards = new Set();
  for (const p of store.P.list) {
    if (p.boardId) boards.add(p.boardId);
    for (const rec of Object.values(p.daily || {})) if (rec.boardId) boards.add(rec.boardId);
  }
  return t.localRecords(owner, anonId(), [...boards]);
}

// Wait for writes before erasing. Only forget the session after the server
// confirms deletion for the same account that saw the confirmation sheet.
async function deleteOnline(manualApple = false) {
  const t = getTransport();
  const owner = t.uid;
  let erased = false;
  try {
    await pauseUploads();
    if ((t.localRecords || !offlineReview()) && !await localRecords(t, owner)) return null;
    if (t.uid !== owner) return null;
    if (!owner) { erased = true; return {ok:true}; }
    const r = await t.call({op:'delete_me',confirm:'DELETE',privacyVersion:1,manualApple});
    if (t.uid !== owner) return null;
    if (r.status === 409 && r.body?.apple === 'retry') return r.body;
    if (r.status !== 200 || !r.body?.ok) return null;
    t.forget?.();
    erased = true;
    return r.body;
  } catch { return null; }
  finally { if (!erased) resumeUploads(); }
}

const friendly = e => (/fetch|network|Failed|reach|sign in/i.test(e.message || '') ? "Can't reach the online service from here. Check your connection, or open the web version" : e.message || 'Something went wrong');

// who we are still waiting on to lock in, by name
function waitingFor() {
  const g = store.game, left = g ? g.players.filter((p, i) => i > 0 && !p.ready).map(p => p.name) : [];
  return 'Locked in. Waiting for ' + (left.length ? left.join(' and ') : 'the others');
}

// ---------- the game, once it is running ----------
function makeRemote(client, code) {
  const r = { client, code, busy: false, inflight: 0, chain: Promise.resolve(), timer: null, playResyncs: 0 };
  const g = () => store.game;
  const fail = async e => {
    r.inflight = Math.max(0, r.inflight - 1);
    if (store.remote !== r) return;
    r.busy = false;
    r.turning = null;
    store.ui.sel = [];
    store.ui.drag = store.ui.pd = null;
    setMsg(/table changed|Out of date|not your turn/.test(e.message) ? 'They played first' : friendly(e));
    if (g()?.pending && !g().unconfirmed && !r.inflight && /table changed|Out of date|Final card turning/i.test(e.message)) {
      // The table has not been changed locally. Play the winning tap through
      // normal polling so a competing final flip still gets its public turn.
      g().pending=false;
      const version=g().version;
      await poll();
      if (r.flipping || g().version!==version) return;
    }
    await resync();
  };

  // While another seat can still add a blind match, dispatch immediately but
  // wait for the authoritative revision before showing a play or pickup.
  r.contest = (action,apply) => {
    const game=g();
    if (game.pending) return;
    game.pending=true;
    r.busy=true;
    r.inflight++;
    client.act(action,game.version).then(async ack=>{
      const res=ack.view ? ack : await client.t.view(code);
      if (store.remote!==r || g()!==game) { r.inflight--; return; }
      const result=apply();
      const out=Online.reconcile(game,res.view,res.version);
      r.inflight--;
      if (!result.ok || out.mode!=='mine') return resync(Online.fromView(res.view),res.version);
      out.rekeys.forEach(k=>rekeyCard(k.from,k.to));
      afterAction(result);
    }).catch(fail);
  };

  r.send = action => {
    const game = g();
    if (action.type === 'swap' || action.type === 'ready') {
      r.inflight++;
      const ui = store.ui;
      r.chain = r.chain.then(() => client.act(action)).then(() => {
        if (action.type === 'ready') countRules(ui);
        r.inflight--;
        pollSoon();
        if (action.type === 'ready' && store.remote === r && store.ui === ui) lockStamp();
      }, fail);
      return;
    }
    // Dispatch immediately, even when adding a held match before the first reply.
    // Each request targets exactly one revision. Never replay it after a conflict.
    const version = game.version + (game.unconfirmed || 0);
    if (game.unconfirmed) action.previous = game.sentCards;
    // A player can tap a blind card before the visible play is acknowledged.
    // Bind the intent to this exact move, never a later snapshot.
    const opening = action.type === 'play' && (game.follow?.pi === 0 ||
      (game.lastEvent?.skippedAll && game.turn === 0 && Shed.zone(game,game.players[0]) === 'down'))
      ? (r.turning = { game, id: null }) : null;
    game.sentCards = action.ids;
    game.unconfirmed = (game.unconfirmed || 0) + 1;
    game.pending = true;
    if (opening) render();
    r.inflight++;
    client.act(action, version).then(async ack => {
      const res = ack.view ? ack : await client.t.view(code);
      r.inflight--;
      if (store.remote !== r) return;
      if (game !== g()) return pollSoon();
      if (version + 1 < game.version + game.unconfirmed) return;
      game.unconfirmed = 0;
      game.sentCards = null;
      const out = Online.reconcile(game, res.view, res.version);
      if (out.mode === 'resync') return resync(out.game, res.version);
      if (out.mode === 'mine') {
        out.rekeys.forEach(k => rekeyCard(k.from, k.to));
        if (opening && r.turning === opening) {
          r.turning = null;
          if (!store.ui.clearing && opening.next != null && Shed.canAct(game,0) && !game.pending &&
              game.players[0].down.some(c => c.id === opening.next)) return r.blind(opening.next);
        }
        if (game.phase === 'over') advance(); else render();
      }
      pollSoon();
    }).catch(fail);
  };

  r.ready = () => {
    g().players[0].ready = true;
    setMsg(waitingFor());
    render();
    r.send({ type: 'ready' });
  };

  // My face-down card: the server has to turn it over first, because I do not know what it is.
  // A second distinct tap is valid only for the immediate continuation of this exact flip.
  r.tryNext = id => {
    const t = r.turning;
    if (!t || t.game !== g() || t.id === id || t.next != null ||
        !g().players[0].down.some(c => c.id === id) || !g().rules.blindFollow) return;
    t.next = id;
    hint('Trying another card if the first goes on');
  };
  r.blind = id => {
    if (g().pending || r.flipping || !Shed.canAct(g(),0)) return;
    const turning = r.turning = { game:g(), id };
    store.ui.busy = true;
    r.busy = true;
    g().pending = true;
    r.inflight++;
    const original = g();
    client.act({ type: 'blind', id }, original.version).then(async ack => {
      const res = ack.view ? ack : await client.t.view(code);
      if (store.remote !== r || g() !== original) { r.inflight--; return; }
      const lev = res.view.lastEvent;
      // a face-down follow-up try comes back as a 'follow' event with the one card it turned
      const card = lev ? (lev.type === 'follow' ? lev.card : (lev.cards || [])[0]) : null;
      if (res.version !== original.version + 1 || lev?.pi !== res.view.me || card?.id !== id) {
        r.inflight--;
        r.turning = null;
        return resync(Online.fromView(res.view), res.version);
      }
      const game = g();
      const rk = card && Online.revealMine(game, card);
      if (!rk) throw new Error('Out of step');
      rekeyCard(rk.from, rk.to);
      const finish = () => {
        if (store.remote !== r || g() !== game) return;
        store.ui.reveal = null;
        afterAction(Shed.playBlind(game, 0, id));
        r.inflight--;
        const out = Online.reconcile(game, res.view, res.version);
        r.turning = null;
        if (out.mode === 'resync') return resync(out.game, res.version);
        if (!store.ui.clearing && (game.follow?.pi === 0 || (lev.skippedAll && game.turn === 0)) &&
            Shed.canAct(game,0) && !game.pending) {
          store.ui.busy = false;
          if (turning.next != null && game.players[0].down.some(c => c.id === turning.next)) {
            render();
            return r.blind(turning.next);
          }
        }
        render();
        pollSoon();
      };
      if (isFinalFlip(game, 0, id)) return finalFlip(id, !!(lev.success || lev.matched), render, finish);
      // Keep the animation off the critical path when a second flip is possible.
      if (res.view.follow && (lev.success || lev.matched)) return finish();
      store.ui.reveal = id;
      render();
      later(finish, 180);
    }).catch(fail);
  };

  // finishing a face-down follow-up go: nothing hidden, so it applies straight away
  r.done = () => {
    const game = g();
    game.pending = true;
    afterAction(Shed.followDone(game, 0));
    r.send({ type: 'done' });
  };

  r.afterDeal = () => {
    const game = g();
    if (game.phase === 'swap') {
      store.ui.busy = !!game.players[0].ready;
      hint(store.ui.busy ? waitingFor() : 'Swaps end when you lock in');
      render();
    } else advance();
  };

  async function poll() {
    if (store.remote !== r) return;
    if (r.busy || r.inflight || store.ui.intro || store.ui.deal || store.ui.drag) return;
    let res;
    try { res = await client.t.view(code); } catch (e) { return; }
    if (store.remote !== r || r.stopped || r.busy || r.inflight || !res) return;
    if (res.version < (g()?.version || 0) || res.version < (r.raw?.version || 0)) return;
    if (!r.raw || res.version !== r.raw.version) r.changedAt = Date.now();
    r.raw = res;
    const game = g();
    // A failed action followed by a failed refresh can leave a pending shadow at
    // the same revision. Recover it even when no opponent move can advance play.
    if (game.pending && !r.inflight && !r.flipping && res.version >= game.version)
      return resync(Online.fromView(res.view), res.version);
    if (res.version <= (game.version || 0)) return;
    applyTrail(game,res);
  }
  function applyTrail(game,res) {
    if (store.remote !== r || game !== g()) return;
    Online.catchUp(game,res.view,res.version,(keys,result)=>{
      keys.forEach(k=>rekeyCard(k.from,k.to));
      store.ui.sel=[];
      const ev=result.event;
      if (game.phase==='play' && clearsPile(ev)) {
        store.ui.resumeSnapshot=()=>{ r.busy=false; applyTrail(game,res); };
        afterAction(result);
        return false;
      }
      rememberPlay(game,ev);
      render();
    });
    if (store.ui.clearing) return;
    function applySnapshot() {
      if (store.remote!==r || game!==g()) return;
      applyRemote(game,res);
    }
    // someone else turned over their last face-down card: show everyone the card turning before anything moves
    const lev = res.view.lastEvent, me = res.view.me, n = res.view.players.length;
    if (lev && !lev.hidden && (lev.type === 'blind' || (lev.type==='follow' && lev.card)) && res.version === (game.version || 0) + 1 && !r.flipping) {
      const pi = (lev.pi - me + n) % n, p = game.players[pi], slot = p && p.down.length === 1 ? p.down[0] : null;
      if (pi !== 0 && slot && slot.hidden && isFinalFlip(game, pi, slot.id)) {
        const card = lev.card || lev.cards[0];
        const from = Object.assign({}, slot);
        Object.assign(slot, { id: card.id, rank: card.rank, suit: card.suit, hidden: false });
        rekeyCard(from, slot);
        r.flipping = true;
        r.busy = true;
        return finalFlip(card.id, !!(lev.success || lev.matched), render, () => { r.flipping = false; r.busy = false; applySnapshot(); });
      }
    }
    applySnapshot();
  }
  function applyRemote(game,res) {
    const out = Online.reconcile(game, res.view, res.version);
    if (out.mode === 'resync') return resync(out.game, res.version);
    if (out.mode === 'step') {
      store.ui.sel = [];
      store.ui.pd = null;
      out.rekeys.forEach(k => rekeyCard(k.from, k.to));
      afterAction(out.result);
    } else if (out.mode === 'mine') {
      out.rekeys.forEach(k => rekeyCard(k.from, k.to));
      render();
    }
  }
  const pollSoon = () => setTimeout(poll, FAST ? 5 : 0); // straight after your move is saved (was 200 ms)
  async function resync(fresh, version) {
    if (store.remote !== r) return;
    if (!fresh) {
      try { const res = await client.t.view(code); if (!res) return; fresh = Online.fromView(res.view); version = res.version; } catch (e) { return; }
    }
    const was = g() && g().phase;
    if (store.remote !== r || version < (g()?.version || 0)) return;
    if (was === 'play' && !fresh.hiddenMiss) r.playResyncs++;
    r.turning = null;
    fresh.version = version;
    fresh.matchCode = code;
    fresh.replayName = fresh.players[0].name;
    fresh.players[0].name = 'You';
    fresh.meta = { tour: false, daily: null, keys: [], online: true };
    if (g()?.matchCode === code) {
      fresh._fbDeal = g()._fbDeal;
      fresh._fbEnd = g()._fbEnd;
    }
    carryReplay(g(),fresh);
    // A replaced game cancels the old burn timer. Reused cards must land clean.
    for (const el of Object.values(store.els)) el?.classList.remove('burning','ashing');
    adoptElements(fresh);
    store.game = fresh;
    store.ui.sel = [];
    store.ui.drag = store.ui.pd = null;
    store.ui.hold = null;
    store.ui.clearing = false;
    store.ui.resumeSnapshot = null;
    store.ui.reveal = null;
    r.busy = false;
    if (was === 'swap' && fresh.phase === 'play') setMsg(who(fresh.turn) + (fresh.turn === 0 ? ' go' : ' goes') + ' first (lowest card)');
    advance();
  }
  // ---- reactions from the others at the table ----
  r.chatAfter = null;
  r.react = text => client.react(text).catch(() => {
    if (store.remote === r) hint('Reaction not sent. Try again in a moment.');
  });
  async function chatPoll() {
    if (store.remote !== r) return clearInterval(r.chatTimer);
    const t = client.t;
    if (!t.chat || !chatOn() || r.readingChat) return;
    r.readingChat = true;
    try {
      // start from now: reactions sent before I sat down (or before a reload) are not replayed
      if (r.chatAfter == null) { r.chatAfter = await t.chatHead(code); return; }
      const rows = await t.chat(code, r.chatAfter);
      if (store.remote !== r || r.stopped || !chatOn()) return;
      for (const m of rows) {
        if (m.id <= r.chatAfter) continue;
        r.chatAfter = Math.max(r.chatAfter, m.id);
        // The cursor already excludes older rows. Phone time may differ from the database.
        if (m.user_id === t.uid || !Reactions.allowed(m.body)) continue;
        const game = g(), i = game && game.seats ? game.seats.indexOf(m.user_id) : -1;
        if (i > 0) chatFrom(i, game.players[i].name, m.body);
      }
    } catch (e) { /* retry from the same cursor */ } finally { r.readingChat = false; }
  }
  // ---- computer players and idle people ----
  // When the seat that must move is the computer's (or someone who left), or a person has been idle for 90s, ask the
  // server to make that move. One move per nudge, so each one animates like anyone else's.
  r.changedAt = Date.now();
  const actorOf = v => {
    if (v.phase==='swap') return v.players.findIndex(p=>!p.ready);
    if (v.phase!=='play') return -1;
    if (v.follow && !v.bots?.includes(v.turn)) {
      const shadow=Online.fromView(v);
      const bot=[...(v.bots||[]),...(v.left||[])].find(i=>Shed.canAct(shadow,(i-v.me+v.players.length)%v.players.length));
      if (bot!=null) return bot;
    }
    return v.turn;
  };
  r.botTurn = () => { const v = r.raw && r.raw.view; if (!v) return false; const a = actorOf(v); return a >= 0 && a !== v.me && ((v.bots || []).includes(a) || (v.left || []).includes(a)); };
  async function maybeNudge() {
    const res = r.raw;
    if (!res || r.nudging || r.busy || r.inflight || store.ui.intro || store.ui.deal || store.ui.drag || store.remote !== r) return;
    const game = g();
    if (!game || (game.version || 0) < res.version) return; // still catching up on screen
    const v = res.view, a = actorOf(v);
    if (a < 0 || a === v.me) return;
    // the computer waits for the last move to play out on screen; a person gets 90 seconds
    if (Date.now() - r.changedAt < (r.botTurn() ? (FAST ? 20 : botPause(v.lastEvent)) : IDLE_MS)) return;
    r.nudging = true;
    try {
      const x = await client.t.call({ op: 'nudge', code, version: res.version });
      if (x.body && x.body.moved) r.pollNow();
    } catch (e) { /* next loop tries again */ } finally { r.nudging = false; }
  }
  // Poll fast while waiting for someone else, slowly while it's my go (nothing changes until I move).
  const waiting = () => { const gm = g(); return !gm || gm.phase !== 'play' || gm.turn !== 0 || gm.players[0].out; };
  const loop = async () => {
    if (store.remote !== r || r.stopped) return;
    r.polling = true;
    try { await poll(); } finally { r.polling = false; }
    await maybeNudge();
    refreshStatus();
    if (store.remote !== r || r.stopped) return;
    const soon = r.soon;
    r.soon = false;
    // with the live channel up, polling is only the safety net
    r.timer = setTimeout(loop, FAST ? POLL : soon ? 60 : r.botTurn() ? 350 : waiting() ? (r.live ? 950 : 450) : r.live ? 4000 : 1500);
  };
  r.over = () => { r.stopped = true; clearTimeout(r.timer); clearInterval(r.chatTimer); if (r.unwatch) r.unwatch(); };
  // one loop only: if a poll is on its way, the next one just comes sooner
  r.pollNow = () => { if (r.stopped) return; if (r.polling) { r.soon = true; return; } clearTimeout(r.timer); r.timer = setTimeout(loop, FAST ? 5 : 16); };
  r.timer = setTimeout(loop, POLL);
  // Live updates (Supabase Realtime): a change to my view of this table pulls it straight away
  if (client.t.watch) {
    r.unwatch = client.t.watch((c, v) => {
      if (store.remote !== r) { if (r.unwatch) r.unwatch(); return; }
      if (c === code && !(v <= (g() && g().version || 0))) r.pollNow();
    }, up => { r.live = up; });
  }
  r.chatTimer = setInterval(chatPoll, FAST ? 60 : 900);
  r.startChat = chatPoll;
  r.resync = resync;
  return r;
}

function startGame(client, code, res) {
  const game = Online.fromView(res.view);
  game.version = res.version;
  game.matchCode = code;
  game.replayName = game.players[0].name;
  game.players[0].name = 'You';
  const r = makeRemote(client, code);
  store.remote = r;
  wireHold();
  hideModal();
  hideWelcome(); // the getting-started card is for solo play; online it would cover the other player's cards
  newGame({ remote: { game } });
  r.startChat();
  later(() => reactHint(), FAST ? 10 : 6000);
}

// ---------- block and report (App Store 1.2) ----------
// Tap or hold another player's name at an online table. A sheet offers block, or report with an optional block.
// The game keeps running underneath; the sheet never takes a turn.
const REASONS = [['name', 'Offensive name'], ['behaviour', 'Abusive reactions'], ['cheating', 'Cheating or stalling'], ['other', 'Something else']];
function playerSheet(pi) {
  const g = store.game, r = store.remote;
  if (!g || !g.online || !r || !g.seats || !g.seats[pi]) return;
  const uid = g.seats[pi], name = g.players[pi].name;
  const t = r.client.t;
  const done = msg => {
    showModal('<h2>' + esc(msg) + '</h2><div class="btns"><button class="btn primary" id="psOk">Back to the game</button></div>');
    $('#psOk').onclick = hideModal;
  };
  const call = async body => {
    try { const x = await t.call(body); return x.status === 200 ? null : (x.body.error || 'Could not send'); } catch (e) { return friendly(e); }
  };
  showModal('<h2>' + esc(name) + '</h2><p>Blocking hides their reactions from you and stops them joining tables you host. Reports are read by a person.</p>' +
    '<div class="btns col"><button class="btn" id="psBlock">Block ' + esc(name) + '</button></div>' +
    '<h3>Report</h3><div class="chips" id="psWhy">' + REASONS.map(([k, l]) => '<button class="chip" data-k="' + k + '">' + l + '</button>').join('') + '</div>' +
    '<label class="tick"><input type="checkbox" id="psAlso" checked> Block them too</label><div class="note err" id="psNote" role="status"></div>' +
    '<div class="btns"><button class="btn" id="psCancel">Cancel</button><button class="btn primary" id="psSend" disabled>Send report</button></div>');
  let why = null;
  document.querySelectorAll('#psWhy .chip').forEach(c => c.onclick = () => {
    why = c.dataset.k;
    document.querySelectorAll('#psWhy .chip').forEach(x => x.classList.toggle('on', x === c));
    $('#psSend').disabled = false;
  });
  $('#psCancel').onclick = hideModal;
  $('#psBlock').onclick = async () => { const e = await call({ op: 'block', user: uid }); if (e) $('#psNote').textContent = e; else done(name + ' is blocked'); };
  $('#psSend').onclick = async () => {
    $('#psSend').disabled = true;
    const e = await call({ op: 'report', user: uid, code: r.code, reason: why, block: $('#psAlso').checked });
    if (e) { $('#psNote').textContent = e; $('#psSend').disabled = false; } else done('Thanks, report sent');
  };
}
let holdWired = false;
function wireHold() {
  if (holdWired) return;
  holdWired = true;
  let timer = null;
  const target = e => { const l = e.target.closest && e.target.closest('.playerActions'); return l && store.game && store.game.online ? +l.id.slice(4) : null; };
  document.addEventListener('pointerdown', e => {
    const pi = target(e);
    if (pi == null) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; playerSheet(pi); }, 550);
  });
  const stop = () => { clearTimeout(timer); timer = null; };
  document.addEventListener('click', e => {
    const pi = target(e);
    if (pi != null) { stop(); playerSheet(pi); }
  });
  ['pointerup', 'pointercancel', 'scroll'].forEach(n => document.addEventListener(n, stop, true));
  document.addEventListener('contextmenu', e => { const pi = target(e); if (pi != null) { e.preventDefault(); stop(); playerSheet(pi); } });
}

// ---------- the lobby ----------
let lobbyTimer = null, clearLobbyEvents = null;
const stopLobby = () => { clearInterval(lobbyTimer); lobbyTimer = null; if (clearLobbyEvents) clearLobbyEvents(); clearLobbyEvents = null; };
const note = t => { const n = $('#olNote'); if (n) { n.textContent = t || ''; n.className = 'note' + (t ? ' err' : ''); } };

// Who I will be at the table: one line with my avatar and name, and Change to edit them in place.
// Never a form in the way: a name is suggested, so a first-timer can just tap the big button.
function identHTML(nm, av) {
  return '<div class="me-card" id="olMe"><span class="me-av" id="olMeAv">' + avHTML(av) + '</span><span class="me-txt"><small>You\'ll play as</small><b id="olMeName">' + esc(nm) + '</b></span>' +
    '<button class="btn sm" id="olEdit" aria-expanded="false" aria-controls="olEditBox">Change</button></div>' +
    '<div id="olEditBox" class="me-edit hidden"><div class="inp"><input id="olName" maxlength="16" aria-label="Your name" autocomplete="off" autocapitalize="words" spellcheck="false" value="' + esc(nm) + '">' +
    '<button class="btn" id="olRoll" aria-label="Suggest another name"><svg class="avsvg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 0 1 13.7-5.6M20 12a8 8 0 0 1-13.7 5.6M17.5 3v3.6h-3.6M6.5 21v-3.6h3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>' +
    '<div class="avs" role="radiogroup" aria-label="Avatar">' + AVATARS.map(a => '<button class="av' + (a === av ? ' on' : '') + '" role="radio" aria-checked="' + (a === av) + '" data-a="' + a + '" aria-label="Avatar">' + avHTML(a) + '</button>').join('') + '</div></div>' +
    '<div id="olNameNote" class="note" role="status"></div>';
}
// Wire the identity line. onValid(ok) lets the sheet enable or disable its main button as you type.
function wireIdent(onValid) {
  const p = prof();
  let av = (p && p.av) || '🦊';
  const check = () => {
    const nc = Names.check($('#olName').value);
    const n = $('#olNameNote');
    n.textContent = nc.ok || !$('#olName').value.trim() ? '' : nc.error;
    n.className = 'note' + (nc.ok ? '' : ' err');
    $('#olMeName').textContent = nc.ok ? nc.name : $('#olName').value.trim() || '…';
    if (onValid) onValid(nc.ok);
    return nc;
  };
  const persist = nc => {
    if (nc.ok && p && (nc.name !== p.name || av !== p.av)) {
      p.name = nc.name;
      p.av = av;
      save();
      backupSoon();
      updateStats();
    }
  };
  $('#olName').enterKeyHint = 'done';
  $('#olName').setAttribute('autocorrect','off');
  $('#olName').onchange = () => persist(check());
  $('#olName').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('#olEdit').click(); }
  };
  $('#olEdit').onclick = () => {
    if (!$('#olEditBox').classList.contains('hidden')) {
      const nc = check();
      if (!nc.ok) { $('#olNameNote').textContent = nc.error; $('#olName').focus(); return; }
      persist(nc);
      $('#olName').value = nc.name;
      $('#olName').blur();
    }
    const box = $('#olEditBox'), open = box.classList.toggle('hidden') === false;
    $('#olEdit').setAttribute('aria-expanded', String(open));
    $('#olEdit').textContent = open ? 'Done' : 'Change';
    if (open) { $('#olName').focus(); $('#olName').select(); }
  };
  $('#olName').addEventListener('input', check);
  $('#olRoll').onclick = () => { $('#olName').value = Names.suggest(); check(); };
  document.querySelectorAll('#olEditBox .av').forEach(b => b.onclick = () => {
    av = b.dataset.a;
    document.querySelectorAll('#olEditBox .av').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    $('#olMeAv').innerHTML = avHTML(av);
  });
  check();
  // Sign in (silently, anonymous) and register the name. Returns a client, or null with the reason shown.
  return async () => {
    const nc = check();
    if (!nc.ok) {
      if ($('#olEditBox').classList.contains('hidden')) $('#olEdit').click();
      $('#olNameNote').textContent = nc.error === 'Pick a name' ? 'Pick a name first' : nc.error;
      $('#olNameNote').className = 'note err';
      $('#olName').focus();
      return null;
    }
    persist(nc);
    const c = new Online.Client(getTransport());
    await c.profile(nc.name, av);
    return c;
  };
}
const defaultName = p => (p && p.name && p.name !== 'You' && p.name !== 'Player 1' && Names.check(p.name).ok ? p.name : Names.suggest());

async function joinLive(code) {
  const c = new Online.Client(getTransport());
  await c.join(code);
  showWaiting(c);
}

export function homeInvites() {
  watchFriends(getTransport(),'home',joinLive);
}

function showOnline(opts) {
  const joinCode = opts && opts.join ? String(opts.join).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) : '';
  if (joinCode) return showInvite(joinCode);
  stopLobby();
  const p = prof();
  showModal('<div class="phead"><h2>Play friends</h2><button class="btn sm" id="olClose">Close</button></div>' +
    '<div id="friendBox" aria-live="polite"></div><div class="note" id="friendNote" role="status"></div>' +
    '<div id="olMine"></div><div id="olNote" class="note" role="status"></div>' +
    '<div class="joinrow"><span>Table code</span><div class="inp"><input id="olCode" maxlength="5" placeholder="ABCDE" aria-label="Table code" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase"><button class="btn" id="olJoin">Join</button></div></div>' +
    '<h3>Play using</h3><div class="seg" id="olRuleSeg" role="radiogroup" aria-label="Rules for your table"><button type="button" data-r="classic" role="radio">Standard</button><button type="button" data-r="extreme" role="radio">Extreme</button><button type="button" data-r="house" role="radio">House Rules</button></div><div id="onlineFriends"></div>' +
    '<div class="btns col"><button class="btn primary big" id="olMake">Create a table<small>Share a link or code with up to 4 friends</small></button></div>' +
    '<div id="friendStart" class="note">No invite? Create a table and send the link to a friend.</div>' +
    '<details class="fold" id="friendPanel"><summary id="friendSummary">Add & manage friends</summary><div id="friendList">Loading…</div></details>' +
    '<div id="newPlayers"></div>' +
    identHTML(defaultName(p), (p && p.av) || '🦊') +
    '<details class="fold"><summary>Rules at this table</summary><div class="invrules" id="olRuleSum"></div></details>' +
    (isNative() && window.Capacitor?.getPlatform?.() !== 'android' ? '<button class="btn sm" id="olAlerts">Enable invite alerts</button><div class="note" id="alertState" role="status"></div><details class="fold" id="extraAlerts"><summary>Optional reminders</summary><p class="note">At most one reminder per 24 hours, between 9am and 9pm in the time zone saved here. Game invitations stay immediate. Applies to the most recently registered iPhone.</p><fieldset disabled id="alertChoices"><label class="row">Evening Daily Deal and streak<input type="checkbox" id="deal62"></label><label class="row">A friend beats my shared score<input type="checkbox" id="rivals62"></label><label class="row">Crew rank drops and Sunday final<input type="checkbox" id="crew62"></label><button class="btn sm" id="saveAlerts62">Save reminders</button></fieldset><p role="status" id="alertNote62"></p></details>' : ''));
  const ident = wireIdent(ok => { $('#olMake').disabled = !ok; $('#olJoin').disabled = !ok; });
  // One tap at a time: the button shows it is working and ignores repeat taps (7 Dec: 13 taps in the app made 13 tables)
  const guard = fn => async ev => {
    const b = ev && ev.currentTarget; if (b && b.dataset.busy) return;
    const was = b && b.innerHTML; if (b) { b.dataset.busy = '1'; b.classList.add('busy'); b.innerHTML = 'Connecting…'; }
    note(''); try { await fn(); } catch (e) { note(friendly(e)); }
    if (b && b.isConnected) { delete b.dataset.busy; b.classList.remove('busy'); b.innerHTML = was; }
  };
  const back = opts?.back || (store.game?.meta?.lobby || store.game?.phase === 'over' ? showHome : null);
  $('#olClose').onclick = back || hideModal;
  if (back) $('#olClose').textContent = opts?.back ? 'Back' : 'Home';
  // host picks the rules up front (Matt, 6 Dec): their own, or the standard game. Remembered for next time.
  const ruleOpts = () => Shed.formatOptions({...Table.optsFromSettings(store.settings),format:store.settings.format});
  const drawRuleSeg = () => {
    const pick = store.settings.format;
    document.querySelectorAll('#olRuleSeg button').forEach(b => { b.classList.toggle('on', b.dataset.r === pick); b.setAttribute('aria-checked', b.dataset.r === pick ? 'true' : 'false'); });
    $('#olRuleSum').innerHTML = formatInfo(ruleOpts()) + (ruleOpts().format === 'house' ? rulesBrief(ruleOpts()) : '');
  };
  document.querySelectorAll('#olRuleSeg button').forEach(b => { b.onclick = () => { store.settings.format = b.dataset.r; save(); drawRuleSeg(); }; });
  drawRuleSeg();
  // 5 seats: anyone with the link can sit until the host starts (a 3rd friend was turned away at 2 seats, 6 Dec)
  const make = $('#olMake'), quick = $('#onlineFriends');
  let creating = false;
  async function createTable(peer) {
    if (creating) return;
    creating = true;
    const rules = ruleOpts();
    const active = () => make.isConnected && !$('#modal').classList.contains('hidden');
    try {
      const c = await ident();
      if (!c || !active()) return;
      await c.create(rules,5);
      if (!active()) return;
      unlock('host');
      let failed = false;
      if (peer) {
        const peers = Array.isArray(peer) ? peer : [peer];
        for (const id of peers) {
          try {
            const result = await social(c.t,'invite',false,id,c.code);
            const friend = result.items.find(x=>x.id===id);
            if (peers.length === 1 && (friend?.invite || (friend?.sentCode && friend.sentCode !== c.code))) {
              // A simultaneous invite or a retry must not create a second waiting room.
              await c.leave();
              c.code = null;
              if (!active()) return;
              if (friend.invite) {
                await social(c.t,'open',true,id,friend.invite);
                return await joinLive(friend.invite);
              }
              c.code = friend.sentCode;
              break;
            }
            if (!friend?.sent || (friend.sentCode && friend.sentCode !== c.code)) failed = true;
          } catch (e) { if (!c.code) throw e; failed = true; }
        }
      }
      if (!active()) return;
      showWaiting(c);
      if (failed) note('Invite not confirmed. Check the list or share this table link.');
    } finally { creating = false; }
  }
  const crew = [...new Set(opts?.crew || [])].filter(Boolean).slice(0,4);
  make.onclick = guard(() => createTable(crew.length ? crew : null));
  if ($('#olAlerts')) $('#olAlerts').onclick = guard(async () => {
    const state = $('#alertState');
    const client = await ident();
    if (!client) return;
    const ok = await askForPush(token => client.t.call({op:'push_token',token,platform:'ios'}));
    state.textContent = ok ? 'Invite alerts enabled on this phone.' : 'Check Notifications for Shiphead in Settings, then retry.';
  });
  const extra=$('#extraAlerts');
  if (extra) {
    const fields=$('#alertChoices'), message=$('#alertNote62'), keys=['deal','rivals','crew'];
    let owner;
    extra.ontoggle=async () => {
      if(!extra.open || owner) return;
      message.textContent='Loading.';
      try {
        const client=await ident();
        if(!client) throw Error();
        const uid=client.t.uid;
        const result=await client.t.call({op:'alerts62'});
        if(!extra.isConnected || !result.body?.ok || uid!==client.t.uid) throw Error();
        owner=uid;
        for(const key of keys) $('#'+key+'62').checked=result.body[key];
        fields.disabled=false;
        message.textContent='';
      } catch {message.textContent='Reminders unavailable. Try reopening this section.';}
    };
    $('#saveAlerts62').onclick=guard(async () => {
      const t=getTransport();
      if(!owner || t.uid!==owner) {message.textContent='Reopen Play Friends first.';return;}
      const prefs=Object.fromEntries(keys.map(key=>[key,$('#'+key+'62').checked]));
      const on=Object.values(prefs).some(Boolean);
      fields.disabled=true;
      try {
        if(on && !await askForPush(token=>t.call({op:'push_token',token,platform:'ios'}))) {
          message.textContent='Allow notifications in Settings and retry.';
          return;
        }
        if(t.uid!==owner) throw Error();
        const result=await t.call({op:'alerts62',save:true,...prefs,zone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'});
        if(!result.body?.ok) throw Error();
        message.textContent=on?'Reminders saved.':'Optional reminders off.';
      } catch {message.textContent='Could not save. Try again.';}
      finally {fields.disabled=false;}
    });
  }
  if (crew.length && !make.disabled) make.click();
  quick.onclick = async e => {
    const b = e.target.closest('[data-quick-invite]');
    if (!b || creating || make.dataset.busy) return;
    const peer = b.closest('[data-peer]').dataset.peer;
    await guard(() => createTable(peer))({ currentTarget:b });
  };
  $('#olJoin').onclick = guard(async () => { const code = $('#olCode').value.trim().toUpperCase(); if (code.length < 5) { $('#olCode').focus(); return note('Enter the 5 letter code'); } const c = await ident(); if (!c || !make.isConnected) return; await c.join(code); if (make.isConnected) showWaiting(c); });
  $('#olCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#olJoin').click(); });
  // tables I am already in, so a game can be picked up again later
  const t = getTransport();
  const box = $('#olMine');
  watchFriends(t,'online',joinLive,null,ident,prof()?.h2h);
  if (t.mine) t.mine().then(list => {
    if (!box.isConnected || !list.length) return;
    list = [...list].sort((a,b)=>Number(b.myTurn)-Number(a.myTurn));
    box.innerHTML = '<h3>Return to a table</h3>' + list.map(x => '<div class="row"><span><b>' + esc(x.code) + '</b><small>' + (x.status === 'lobby' ? 'Waiting to start' : x.swapping ? 'Choose your cards' : x.myTurn ? 'Your turn' : 'Their turn') + '</small></span><span class="ctl"><button class="btn sm' + (x.myTurn ? ' primary' : '') + ' olRes" data-code="' + esc(x.code) + '">' + (x.status === 'lobby' ? 'Rejoin' : 'Resume') + '</button></span></div>').join('');
    box.querySelectorAll('.olRes').forEach(b => { b.onclick = () => { const c = new Online.Client(t); c.code = b.dataset.code; showWaiting(c); }; });
  }, () => {
    if (box.isConnected) box.textContent = 'Could not check open tables. You can still enter a code.';
  });
}

// The table's rules as a player new to it needs them: "Standard rules", or "Standard rules, plus:" and only the differences, in gold.
function rulesBrief(opts) {
  if (opts.format === 'extreme') return '<strong>Extreme &middot; Two Jokers in play</strong>' +
    '<div class="hl">Follow a Joker with another Joker or at least one red card. Matching black cards can join it.</div><div>3 stings &middot; 4 is invisible &middot; 8 skips</div>';
  if (opts.format === 'classic') return '<strong>Classic</strong><div>2 resets &middot; 7 lowers &middot; 8 skips &middot; 10 burns</div>';
  if (opts.format && formats[opts.format]) return '<small>'+formats[opts.format][0]+'</small>'+Meta.summarise(opts).map(line=>'<div class="hl">'+esc(line)+'</div>').join('');
  const lines = Meta.houseLines(opts);
  return lines.length ? '<small>House rules: changes from standard</small>' + lines.map(l => '<div class="hl">' + esc(l) + '</div>').join('') : '<small>Standard rules</small><div>2 resets · 7 lowers · 8 skips · 10 burns</div>';
}

// Someone tapped an invite link. One screen: whose table, the rules in brief, who I'll be, and one big Sit down.
function showInvite(code) {
  stopLobby();
  const p = prof();
  showModal('<h2><span id="olInvTitle">You\'re invited</span></h2><p class="lead" id="olInvSub">Table ' + esc(code) + ' · Shiphead</p><div id="olInvRules" class="invrules"></div>' +
    identHTML(defaultName(p), (p && p.av) || '🦊') +
    '<div class="btns col"><button class="btn primary big" id="olSit">Sit down</button></div><div id="olNote" class="note" role="status"></div>' +
    '<div class="btns"><button class="btn quiet" id="olNotNow">Not now</button></div>');
  const ident = wireIdent(ok => { $('#olSit').disabled = !ok; });
  // a first-timer has only a made-up name: show the name box straight away so they can put their own in.
  // Tapping it selects the suggestion, so typing replaces it.
  if (!(p && p.name && p.name !== 'You' && p.name !== 'Player 1' && Names.check(p.name).ok)) {
    $('#olEditBox').classList.remove('hidden');
    $('#olEdit').setAttribute('aria-expanded', 'true');
    $('#olEdit').textContent = 'Done';
    $('#olMe').querySelector('small').textContent = 'Your name at the table';
  }
  $('#olName').addEventListener('focus', () => $('#olName').select());
  $('#olNotNow').onclick = hideModal;
  const t = getTransport();
  t.call({ op: 'peek', code }).then(r => {
    // only a real "no such table" says closed; any other failure keeps the plain invite and Sit down still works
    if (!$('#olInvTitle') || (r.status !== 200 && r.status !== 404)) return;
    const info = r.status === 200 ? r.body : null;
    if (!info) { $('#olInvTitle').textContent = 'That table has closed'; $('#olInvSub').textContent = 'Ask your friend for a new link, or play the computer for now.'; $('#olSit').textContent = 'Play the computer'; $('#olSit').onclick = hideModal; return; }
    $('#olInvTitle').textContent = info.host + ' invited you';
    $('#olInvSub').textContent = 'Table ' + code + ' · ' + info.seated + ' of ' + info.max + ' seats taken';
    $('#olInvRules').innerHTML = rulesBrief(info.rules);
    if (info.status !== 'lobby' && !info.mine) { $('#olInvSub').textContent = 'That game has already started. Ask for a link to the next one.'; $('#olSit').textContent = 'Play the computer'; $('#olSit').onclick = hideModal; }
  }, () => {});
  $('#olSit').onclick = async () => {
    note('');
    $('#olSit').disabled = true;
    try {
      const c = await ident();
      if (c) {
        await c.join(code); showWaiting(c); return;
      }
    } catch (e) { note(friendly(e)); }
    if ($('#olSit')) $('#olSit').disabled = false;
  };
}

function showWaiting(c, rematching = false) {
  stopLobby();
  const code = c.code;
  const previous = rematching && store.game;
  let autoDeal = previous?.seats?.length === 2 && !previous.bots?.length && !previous.left?.length;
  let leaving = false, starting = false, loading = false, checkingLeave = false;
  const sameRules = rules => {
    // The server stores options in the lobby and expanded rules in a game.
    // JSONB can reorder keys. Joker games also include the player count.
    const sorted = (_, v) => v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v;
    return JSON.stringify({...previous.rules,players:2},sorted) ===
      JSON.stringify({...Shed.makeRuleset(rules),players:2},sorted);
  };
  // One job per screen: the status line says what happens next, Start stays in reach at the bottom,
  // and the rules and the vote form are folded away until someone wants them.
  showModal('<h2>Table ' + esc(code) + '</h2><p class="olstatus" id="olStatus" role="status">Getting the table…</p>' +
    '<div id="lobbyInbox" aria-live="polite"></div>' +
    '<details open id="olInv" class="fold hidden"><summary>Invite friends</summary><div id="friendBox" aria-live="polite"></div>' + inviteHTML(code) + '</details>' +
    '<div id="olVote"></div><div id="olLast" class="note" role="status"></div>' +
    '<h3>Game format</h3><div class="seg" id="olFormats" role="group" aria-label="Game format">' +
    Object.entries(formats).map(([key,[name]])=>'<button disabled data-format="'+key+'">'+name+'</button>').join('') +
    '</div><p id="olFormatHint" class="ex"></p><div id="olNote" class="note" role="status"></div>' +
    '<details class="fold" id="olPropBox"><summary>Change a house rule</summary>' + proposeHTML() +
    '<p class="ex">Everyone votes. The majority wins and the host settles a tie.</p></details>' +
    '<h3>Players</h3><div id="olSeats"></div><div class="note" id="friendNote" role="status"></div>' +
    '<div class="invrules" id="olBrief"></div><details class="fold" id="olRulesBox"><summary id="olRulesSum">House rules</summary><div id="olRules"></div><div class="btns"><button class="btn sm primary" id="olGotIt">Got it</button></div></details>' +
    '<div class="btns stick"><button class="btn" id="olPark">Home</button><button class="btn" id="olLeave">Leave</button><button class="btn primary" id="olStart" disabled>Start game</button></div>');
  const rematchSheet = $('#olStatus').closest('.sheet');
  if (autoDeal) {
    rematchSheet.classList.add('feltWait');
    rematchSheet.querySelector('h2').textContent = 'Rematch';
  }
  wireInvite(code);
  let cur = null, ticked = null, request = 0, applied = 0, joined = false;
  const seats = $('#olSeats');
  const friends = watchFriends(c.t,'lobby',async target => {
    const next = new Online.Client(c.t);
    await next.join(target);
    stopLobby();
    try { await c.leave(); } catch { /* previous lobby may already have closed */ }
    showWaiting(next);
  },code);
  $('#olGotIt').onclick = () => { $('#olRulesBox').open = false; };
  const act = fn => async () => {
    if (starting || leaving || loading) return;
    autoDeal = false; // Editing this table switches back to a manual start.
    note('');
    try { await fn(); } catch (e) { if (seats.isConnected) note(friendly(e)); }
    tick();
  };
  const choices = Array.from(document.querySelectorAll('#olFormats button'));
  let proposing = false;
  for (const choice of choices) choice.onclick = act(async () => {
    if (proposing || !cur || cur.vote) return;
    proposing = true;
    choices.forEach(b=>{ b.disabled = true; });
    try { await c.propose({type:'format', value:choice.dataset.format}); }
    finally { proposing = false; }
  });
  $('#tblChange').onchange = () => { if (cur) fillChange(cur.rules); };
  $('#tblPropose').onclick = act(async () => { const ch = cur && readChange(cur.rules); if (ch) await c.propose(ch); });
  const tick = async () => {
    if (!seats.isConnected) { if (lobbyTimer === timer) stopLobby(); return; }
    if (leaving || starting || loading) return;
    const seq = ++request;
    let lob;
    try { lob = await c.t.lobby(code); } catch (e) { if (seats.isConnected && seq === request) note(friendly(e)); return; }
    if (!seats.isConnected || seq < applied || leaving || starting || loading) return;
    applied = seq;
    if (checkingLeave && !lob?.seats.some(s => s.id === c.t.uid)) { stopLobby(); return showOnline(); }
    if (!lob) { stopLobby(); return showOnline(), note('That table has closed'); }
    const host = c.t.uid === lob.host;
    if (autoDeal && (!host || lob.vote || proposing || lob.seats.length > 2 ||
        lob.seats.some(s => s.bot || !previous.seats.includes(s.id)) || !sameRules(lob.rules))) autoDeal = false;
    if (rematchSheet.classList.contains('feltWait') && (lob.vote || proposing || lob.seats.length > 2 || (host && !autoDeal && lob.status === 'lobby') ||
        lob.seats.some(s => s.bot || !previous?.seats?.includes(s.id)))) {
      rematchSheet.classList.remove('feltWait');
      rematchSheet.querySelector('h2').textContent = 'Table ' + code;
    }
    const roster = lob.seats.map(s => '<div class="row seatRow"><span><b>' + esc(s.name) + '</b>' + (s.id === c.t.uid ? ' · you' : '') + (s.bot ? ' · computer' : s.id === lob.host ? ' · host' : '') + '</span>' +
      (s.bot && host ? '<button class="linkbtn" data-unbot="' + esc(s.id) + '" aria-label="Remove ' + esc(s.name) + '">Remove</button>' :
        !s.bot && s.id !== c.t.uid ? '<span class="seatFriend" data-peer="' + esc(s.id) + '"></span>' : '') + '</div>').join('') +
      (host && lob.seats.length < (lob.max || 5) ? '<div class="btns"><button class="btn" id="olBot">Add a computer player</button></div>' : '');
    if (seats.dataset.roster !== roster) { seats.innerHTML = roster; seats.dataset.roster = roster; }
    friends(lob.seats);
    document.querySelectorAll('[data-unbot]').forEach(b => b.onclick = act(() => c.t.call({ op: 'remove_bot', code, user: b.dataset.unbot })));
    if ($('#olBot')) $('#olBot').onclick = act(async () => { $('#olBot').disabled = true; const x = await c.t.call({ op: 'add_bot', code }); if (x.status !== 200) throw new Error(x.body.error || 'Could not add'); });
    const lines = Meta.summarise(lob.rules), changes = Meta.houseLines(lob.rules).length;
    $('#olBrief').innerHTML = rulesBrief(lob.rules);
    $('#olRules').innerHTML = '<h3>Every action card</h3>' + lines.map(l => '<div class="row"><span>' + esc(l) + '</span></div>').join('');
    $('#olRulesSum').textContent = 'House rules · ' + (changes ? changes + ' change' + (changes > 1 ? 's' : '') + ' from standard' : 'standard');
    // Keep the short summary visible even when full rules are folded.
    cur = lob;
    const mine = c.t.uid === lob.host;
    const hostName = (lob.seats.find(s => s.id === lob.host) || {}).name || 'the host';
    const others = lob.seats.filter(s => s.id !== c.t.uid).map(s => s.name);
    const guests = lob.seats.filter(s => s.id !== lob.host && !s.bot);
    const status = lob.vote ? (lob.vote.change.type === 'format' ? 'Vote on a change of game format' : 'A rule change is being voted on')
      : !mine ? 'You\'re in. Waiting for ' + hostName + ' to start'
      : guests.length ? guests.map(s => s.name).join(', ') + ' joined. Ready to start.'
      : others.length ? 'Ready to start. You can still invite friends.'
      : autoDeal ? 'Waiting for your opponent. The rematch starts when they join.'
      : rematching ? 'Rematch requested. Waiting for players to join.' : 'Waiting for a friend to join';
    if ($('#olStatus').textContent !== status) $('#olStatus').textContent = status;
    const invite = $('#olInv');
    invite.classList.toggle('hidden', !mine || lob.seats.length >= (lob.max || 5));
    if (mine && !!guests.length !== joined) {
      joined = !!guests.length;
      invite.open = !joined;
      invite.querySelector('summary').textContent = joined ? 'Invite more friends' : 'Invite friends';
      if (joined) {
        $('#olQrBox').classList.add('hidden');
        $('#olQr').setAttribute('aria-expanded', 'false');
        $('#olStatus').closest('.sheet').scrollTop = 0;
      }
    }
    const room = { players: lob.seats.filter(s => !s.bot), hostId: lob.host, opts: lob.rules, vote: lob.vote }; // the computer doesn't vote
    if (room.vote?.change.type === 'format') {
      const arrivals = room.players.map(p=>p.id).filter(id=>!room.vote.voters.includes(id));
      room.vote = {...room.vote,voters:room.vote.voters.concat(arrivals)};
    }
    const voteBox = $('#olVote');
    const voteKey = lob.vote ? JSON.stringify([lob.vote,room.players,lob.host]) : '';
    if (voteBox.dataset.view !== voteKey) {
      voteBox.innerHTML = lob.vote ? voteCard(room, c.t.uid) : '';
      voteBox.dataset.view = voteKey;
      if (lob.vote) voteBox.scrollIntoView({block:'nearest'});
    }
    if (lob.vote) {
      $('#vSeconds').textContent = Math.max(0,Math.ceil((lob.vote.deadline-Date.now())/1000));
      $('#vYes').onclick = act(() => c.vote('yes'));
      $('#vNo').onclick = act(() => c.vote('no'));
      const w = $('#vWithdraw'); if (w) w.onclick = act(() => c.cancelVote());
      // time is up: ask the server to settle it (it checks its own clock)
      if (Date.now() > lob.vote.deadline + 200 && ticked !== lob.vote.id) { ticked = lob.vote.id; c.tick().catch(() => {}); }
    }
    $('#olLast').textContent = lob.note || '';
    const fixed = ['classic','extreme'].includes(lob.rules?.format);
    const current = lob.rules.format || 'house';
    for (const b of choices) {
      const selected = b.dataset.format === current;
      b.classList.toggle('on',selected);
      b.setAttribute('aria-pressed',String(selected));
      b.disabled = selected || !!lob.vote || proposing;
    }
    $('#olFormatHint').textContent = lob.vote ? 'Finish the vote to change format.' :
      (room.players.length === 1 ? 'Choose a format before you start.' : 'Tap another format to ask everyone to switch.') +
      (fixed ? ' Choose House Rules to edit individual rules.' : '');
    $('#tblPropose').closest('details')?.classList.toggle('hidden',fixed);
    $('#tblPropose').disabled = fixed || !!lob.vote;
    if(fixed) $('#olRulesSum').textContent = formats[lob.rules.format][0]+' · Fixed rules';
    $('#tblPropose').textContent = lob.vote ? 'Vote open' : 'Propose';
    fillChange(lob.rules);
    $('#olStart').style.display = mine ? '' : 'none';
    $('#olLeave').classList.toggle('wide', !mine);
    $('#olStart').disabled = lob.seats.length < 2 || !!lob.vote;
    if (lob.status === 'playing' || lob.status === 'over') {
      // The server marks the game playing before publishing either hand.
      // Keep polling until our own view is available, even after a network error.
      loading = true;
      $('#olLeave').disabled = $('#olStart').disabled = true;
      $('#olStatus').textContent = 'Getting your cards…';
      try {
        const res = await c.t.view(code);
        if (res && seats.isConnected) { stopLobby(); startGame(c, code, res); }
      } catch (e) { if (seats.isConnected) note(friendly(e)); }
      finally { loading = false; }
    } else if (autoDeal && lob.status === 'lobby' && lob.seats.length === 2 &&
        previous.seats.every(id => lob.seats.some(s => s.id === id)) && !document.hidden) {
      await start();
    }
  };
  $('#olPark').title = 'Keep this table open. Return through Play friends.';
  $('#olPark').parentElement.insertAdjacentHTML('beforebegin','<small style="flex-basis:100%;text-align:center">Home keeps your seat. Leave gives it up.</small>');
  $('#olPark').onclick = () => { stopLobby(); showHome(); };
  const leave = $('#olLeave'), startButton = $('#olStart');
  leave.onclick = async () => {
    if (leaving || starting || loading) return;
    autoDeal = false;
    leaving = leave.disabled = startButton.disabled = true;
    applied = ++request;
    note('');
    $('#olStatus').textContent = 'Leaving…';
    try {
      await c.leave();
      if (seats.isConnected) { stopLobby(); showOnline(); }
    } catch {
      if (!seats.isConnected) return;
      checkingLeave = true;
      leaving = leave.disabled = false;
      leave.textContent = 'Retry leave';
      note('Couldn’t confirm you left. Check your connection and retry.');
      tick();
    }
  };
  const start = async () => {
    if (leaving || starting || loading) return;
    autoDeal = false;
    starting = leave.disabled = startButton.disabled = true;
    applied = ++request;
    note('');
    $('#olStatus').textContent = 'Dealing…';
    try { await c.start(); }
    catch (e) { if (seats.isConnected) note(friendly(e)); }
    finally {
      starting = leave.disabled = false;
      if (seats.isConnected) tick();
    }
  };
  startButton.onclick = start;
  const timer = lobbyTimer = setInterval(tick, POLL);
  const resume = () => { if (!document.hidden) tick(); };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', resume);
  clearLobbyEvents = () => {
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('focus', resume);
  };
  tick();
}

// The game-over sheet of an online game: Rematch is the big button. If someone else asked first, it says so and one tap sits you down.
// After an online game, the app asks once whether to tell you when friends start a game or want a rematch.
function offerPush() {
  const r = store.remote;
  if (!r) return;
  askForPush(token => r.client.t.call({ op: 'push_token', token, platform: 'ios' }));
}

function wireRematch(instant = false) {
  if (!instant) offerPush();
  const r = store.remote;
  const again = $(instant ? '#instantRematch' : '#again'), back = $(instant ? '#endExit' : '#setup');
  if (!r || !r.code || !again) return;
  const old = r.code, t = getTransport();
  const current = () => again.isConnected && !$('#modal').classList.contains('hidden') && store.remote === r;
  const status = document.createElement('div');
  status.className = 'note';
  status.setAttribute('role','status');
  status.id = 'rematchStatus';
  if (instant) again.before(status);
  else {
    again.parentElement.before(status);
    back.textContent = 'Back to online';
    back.onclick = showOnline;
    again.textContent = 'Rematch';
  }
  const g = store.game;
  const duel = prof().h2h['h:' + g.seats?.[1]]?.duel;
  if (instant && duel?.code && duel.code === g.matchCode && !g.stalemate) {
    again.textContent = duel.w === 2 || duel.l === 2 ? 'Rematch · New set' :
      duel.w === duel.l ? 'Rematch · Decider' : 'Rematch · Game 2';
  }
  if (!instant && !g.stalemate && duel?.code && duel.code === g.matchCode) {
    const {w,l,setsWon,setsLost} = duel;
    const done = w === 2 || l === 2;
    const verdict = done ? (w === 2 ? 'You won the set' : 'Set lost') :
      w === l ? 'Decider next' : w > l ? 'One win to seal it' : 'Win to stay in it';
    const card = document.createElement('div');
    card.className = 'soloScore';
    card.id = 'duelScore';
    card.innerHTML = '<small>Your 1v1 · Best of three</small><span>You <b>' + Number(w) + ' – ' +
      Number(l) + '</b> ' + esc(store.game.players[1].name) + '</span><small>' + verdict +
      (done ? ' · Sets ' + Number(setsWon) + '–' + Number(setsLost) : '') + '</small>';
    const anchor = $('#modal .dbig')?.nextElementSibling || $('#rivals') || again.parentElement;
    anchor.before(card);
    again.textContent = done ? 'Rematch · New set' : w === l ? 'Rematch · Decider' :
      w > l ? 'Rematch · Game 2' : 'Revenge match';
  }
  const go = async () => {
    if (!current() || again.disabled) return;
    again.disabled = true;
    if (instant) $('#toResults').disabled = true;
    again.textContent = 'Connecting…';
    try {
      const c2 = new Online.Client(t);
      c2.code = old;
      await c2.rematch();
      clearInterval(timer);
      if (current()) showWaiting(c2,true);
    } catch (e) {
      if (!current()) return;
      again.disabled = false;
      if (instant) $('#toResults').disabled = false;
      again.textContent = 'Retry rematch';
      status.textContent = friendly(e);
    }
  };
  again.onclick = go;
  // someone else may ask first: say who, so the tap feels like accepting
  const look = async () => {
    if (!current()) return clearInterval(timer);
    if (again.disabled || document.hidden) return;
    let lob;
    try { lob = await t.lobby(old); } catch (e) { return; }
    if (!lob?.next || !current() || again.disabled) return;
    let who = 'Your friend';
    try { const pk = await t.call({ op: 'peek', code: lob.next }); if (pk.status === 200) { if (pk.body.mine) return; who = pk.body.host; } } catch (e) {}
    if (!current() || again.disabled) return;
    status.textContent = who + ' wants a rematch.';
    status.style.color = 'var(--brass2)';
    status.style.fontWeight = 'bold';
    again.textContent = 'Join rematch';
    back.textContent = 'No thanks';
    clearInterval(timer);
  };
  const timer = setInterval(look, FAST ? 60 : 1500);
  look();
}

export { deleteOnline, getTransport, playerSheet, fetchRivals, showOnline, wireRematch };
