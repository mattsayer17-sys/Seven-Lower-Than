// Tester feedback and anonymous play counts (8 Dec, for the stranger beta).
//
// Three streams, the way playtests are usually run:
// - behaviour: a handful of anonymous events (opened, game started, finished, quit part-way) so we can see where
//   people drop off without asking them anything;
// - opinion: one tap after a game ("how was that game?"), the same question every time so answers compare,
//   with one optional free-text box; shown sparingly, never in the way of Play again;
// - anytime: a Send feedback button in Profile.
// No account, name or email is needed. "anon" is a random id kept on the device. Rows can only be added, never read
// back from the app. Nothing here can block or delay a card tap: only feedback waits for confirmation.
import CFG from '../online-config.js';
import { $ } from './dom.js';
import { getTransport } from './online.js';

const KEY = 'ms.fb';
let st = { anon: '', games: 0, asked: 0, askedDay: '', opened: '', sent: 0 };
try { st = Object.assign(st, JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { /* fresh */ }
// crypto, not Math.random: the game's own randomness must not shift because of this (tools/compare.js replays seeds)
if (!st.anon) st.anon = Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('');
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
keep();

const cap = () => window.Capacitor;
const platform = () => { const c = cap(); return c && c.isNativePlatform && c.isNativePlatform() ? (c.getPlatform ? c.getPlatform() : 'ios') : 'web'; };
let build = platform() === 'ios' ? '1.0(67)' : null;
(function () { try { const A = cap() && cap().Plugins && cap().Plugins.App; if (A && A.getInfo) A.getInfo().then(i => { build = i && (i.version + '(' + i.build + ')'); }).catch(() => {}); } catch (e) { /* web */ } })();
const today = () => new Date().toISOString().slice(0, 10);
// A local HTTP test must be as isolated as one loaded from disk. Capacitor serves the real app on localhost.
export const offlineReview = () => location.protocol === 'file:' || !!window.__MS_FAST || !!navigator.webdriver ||
  (platform() === 'web' && (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.preview.chatgpt.site') || location.hostname.endsWith('--preview.chatgpt.site')));
const off = () => !CFG.url || !CFG.key || window.__MS_NO_STATS === true || (offlineReview() && !window.__MS_STATS);
const dry = offlineReview;

const pending = new Set();
let erasing = false;
export async function pauseUploads() {
  erasing = true;
  await Promise.allSettled([...pending]);
}
export function resumeUploads() { erasing = false; }
export function sendRecord(table, row) {
  if (erasing) return Promise.reject(Error('Deletion in progress'));
  const t = getTransport();
  const request = t.recordHeaders(t.uid).then(headers => fetch(CFG.url + '/rest/v1/' + table, {
    method:'POST', keepalive:true, headers:{...headers,Prefer:'return=minimal'},
    body:JSON.stringify(row), signal:AbortSignal.timeout(15000)
  }));
  pending.add(request);
  const clear = () => pending.delete(request);
  request.then(clear,clear);
  return request;
}

export function metricsControl() {
  return '<label class="row"><span>Share play statistics<small>Game activity linked by a random device ID. No player names.</small></span><input type="checkbox" id="playMetrics" '+(st.optOut?'':'checked')+'></label>';
}
export function wireMetrics() {
  const box = $('#playMetrics');
  if (box) box.onchange = () => { st.optOut = !box.checked; keep(); };
}
function post(table, row) {
  if (table === 'shed_events' && st.optOut) return;
  if (off() || erasing) return;
  if (table === 'shed_events') row.data = { ...row.data, release:67,
    channel:dry() ? 'review' : platform() === 'ios' ? 'ios-beta' : platform() };
  if (window.__fbLog) window.__fbLog.push([table, row]);
  if (dry()) return;
  try {
    sendRecord(table, Object.assign({ anon: st.anon, platform: platform(), build: build || null }, row)).catch(() => {});
  } catch (e) { /* offline */ }
}

const modeOf = g => !g ? null : g.online ? 'online' : (g.meta && g.meta.daily) ? 'daily' : store_tour(g) ? 'tour' : 'solo';
function store_tour(g) { return !!(g && g.meta && g.meta.tour); }

// Opaque link token per shared table. Never record the table code or a player name.
const refs = new Map();
let incoming;
export function acceptReferral(url) {
  try {
    const q = new URL(url).searchParams, id=q.get('ref');
    if (/^[a-f0-9]{24}$/.test(id || '') && q.get('join')) incoming={code:q.get('join').toUpperCase(),id};
  } catch { /* malformed link */ }
}
acceptReferral(location.href);
export function referral(code) {
  if (!refs.has(code)) refs.set(code,Array.from(crypto.getRandomValues(new Uint8Array(12)),v=>v.toString(16).padStart(2,'0')).join(''));
  return refs.get(code);
}
export function shareTable(code) {
  post('shed_events',{kind:'share',mode:'online',data:{ref:referral(code)}});
}
export function trackOpen() {
  if (st.opened === today() && st.release === 67) return;
  st.release = 67;
  st.opened = today(); keep();
  post('shed_events', { kind: 'open' });
}

// a new deal: if the last game was still going, that was a quit part-way (where people give up is the key number)
export function trackStart(g, prev) {
  if (prev && !prev.meta?.counted && prev.phase && prev.phase !== 'over' && !prev._fbEnd) post('shed_events', { kind: 'quit', mode: modeOf(prev), data: {deal:prev._fbDeal}, n: prev.turns || prev.turnCount || null });
  if (g && !g._fbDeal) {
    // Random per deal. Never upload the join code, opponent identifiers or seed.
    g._fbDeal = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(16).padStart(8,'0')).join('');
    post('shed_events', { kind:'start', mode:modeOf(g), data:{ deal:g._fbDeal, previousFinishes:st.games, ref: g.online && incoming?.code === g.matchCode ? incoming?.id : undefined } });
  }
}

export function trackEnd(g) {
  if (!g || g._fbEnd) return;
  g._fbEnd = true;
  if (modeOf(g) === 'tour') return;
  st.games++; keep();
  const lost = g.loser === 0, place = g.finished ? g.finished.indexOf(0) : -1;
  post('shed_events', { kind: 'end', mode: modeOf(g), n: place, data: { deal:g._fbDeal, lost, players: g.players.length } });
}

export function trackShare(mode) { post('shed_events', { kind: 'share', mode: mode || null }); }

// After-game question: from the 2nd finished game, at most once a day and 6 times in all, and never after the player
// has already sent feedback that day. One tap answers it; the text box is optional.
export function askHTML(g) {
  if (off() || !g || modeOf(g) === 'tour') return '';
  if (st.games < 2 || st.asked >= 6 || st.askedDay === today() || st.sent && st.sentDay === today()) return '';
  st.askedDay = today(); st.asked++; keep();
  post('shed_events', { kind: 'feedback_prompt', mode: modeOf(g) });
  const faces = ['😣', '🙁', '😐', '🙂', '😄'];
  return '<div class="fbask" id="fbAsk"><p class="fbq">How was that game?</p><div class="fbfaces">' +
    faces.map((f, i) => '<button class="fbface" data-r="' + (i + 1) + '" aria-label="' + (i + 1) + ' out of 5">' + f + '</button>').join('') +
    '</div><div class="fbmore hidden"><textarea id="fbText" maxlength="600" rows="2" placeholder="What annoyed or confused you? (optional)"></textarea><button class="btn small" id="fbSend">Send</button></div></div>';
}

export function wireAsk(g) {
  const box = $('#fbAsk');
  if (!box) return;
  let rating = 0;
  box.querySelectorAll('.fbface').forEach(b => b.onclick = () => {
    rating = +b.dataset.r;
    box.querySelectorAll('.fbface').forEach(x => x.classList.toggle('on', x === b));
    box.querySelector('.fbmore').classList.remove('hidden');

  });
  const s = $('#fbSend');
  if (s) s.onclick = async () => {
    const t = ($('#fbText').value || '').trim();
    if (!await submitFeedback(s, { rating, body: t || null, source: 'after_game', context: ctx(g) }, box.querySelectorAll('textarea, .fbface'))) return;
    box.innerHTML = '<p class="fbthanks">Thanks, that really helps.</p>';
  };
}

function ctx(g) {
  if (!g) return null;
  return { mode: modeOf(g), lost: g.loser === 0, players: g.players ? g.players.length : null, games: st.games };
}

async function submitFeedback(button, row, fields) {
  if (button.disabled) return false;
  const lock = value => {
    button.disabled = value;
    for (const field of fields) field.disabled = value;
  };
  lock(true);
  button.textContent = 'Sending…';
  try {
    if (off() || erasing) throw Error();
    if (dry()) {
      window.__fbLog?.push(['shed_feedback', row]);
      if (window.__fbTestFail) throw Error();
    } else {
      const response = await sendRecord('shed_feedback', { anon:st.anon, platform:platform(), build, ...row });
      if (!response.ok) throw Error();
    }
  } catch {
    lock(false);
    button.textContent = 'Retry';
    if (!button.parentNode.parentNode.querySelector('[role="alert"]')) {
      button.parentNode.insertAdjacentHTML('beforebegin', '<p role="alert">Delivery unconfirmed. Check your connection.</p>');
    }
    return false;
  }
  st.sent++; st.sentDay = today(); keep();
  return button.isConnected;
}

// Profile: Send feedback (any time). Optional email only if they want a reply.
export function buttonHTML() {
  return off() ? '' : '<div class="btns"><button class="btn" id="fbOpen">Send feedback</button></div>';
}

// Header button (one tap from any screen) and the Profile button both open the same form.
export function openFeedback(show, back) {
    show('<h2>Send feedback</h2><p>Anything at all: a bug, a rule we got wrong, something that felt slow or confusing, or what you loved. Your message goes to the Shiphead feedback inbox.</p>' +
      '<textarea id="fbBody" maxlength="2000" rows="5" placeholder="What happened, or what would make it better?"></textarea>' +
      '<p class="note">Or email <a href="mailto:hello@playshiphead.com">hello@playshiphead.com</a>.</p>' +
      '<label class="row"><span>Email (optional)<small>Only if you would like a reply</small></span></label><input id="fbEmail" type="email" maxlength="200" autocomplete="email" placeholder="you@example.com">' +
      '<div class="btns"><button class="btn" id="fbCancel">Cancel</button><button class="btn primary" id="fbGo">Send</button></div>');
    $('#fbCancel').onclick = back;
    $('#fbGo').onclick = async () => {
      const body = ($('#fbBody').value || '').trim(), email = ($('#fbEmail').value || '').trim();
      if (!body) { $('#fbBody').focus(); return; }
      if (!$('#fbEmail').reportValidity()) return;
      if (!await submitFeedback($('#fbGo'), { body, email:email || null, source:'button', context:{games:st.games} },
        [$('#fbBody'), $('#fbEmail'), $('#fbCancel')])) return;
      show('<h2>Thank you</h2><p>Your feedback was received.</p><div class="btns"><button class="btn primary" id="fbDone">Done</button></div>');
      $('#fbDone').onclick = back;
    };
}

export function wireButton(showModal, back) {
  const b = $('#fbOpen');
  if (!b) return;
  b.onclick = () => openFeedback(showModal, back);
}

export const __fbState = () => st;
export const anonId = () => st.anon;
