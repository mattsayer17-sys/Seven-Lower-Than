// Tester feedback and anonymous play counts (8 Dec, for the stranger beta).
//
// Three streams, the way playtests are usually run:
// - behaviour: a handful of anonymous events (opened, game started, finished, quit part-way) so we can see where
//   people drop off without asking them anything;
// - opinion: one tap after a game ("how was that game?"), the same question every time so answers compare,
//   with one optional free-text box; shown sparingly, never in the way of Play again;
// - anytime: a Send feedback button in Profile.
// No account, name or email is needed. "anon" is a random id kept on the device. Rows can only be added, never read
// back from the app. Nothing here can block or delay a card tap: every send is fire-and-forget.
import CFG from '../online-config.js';
import { $ } from './dom.js';

const KEY = 'ms.fb';
let st = { anon: '', games: 0, asked: 0, askedDay: '', opened: '', sent: 0 };
try { st = Object.assign(st, JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch (e) { /* fresh */ }
// crypto, not Math.random: the game's own randomness must not shift because of this (tools/compare.js replays seeds)
if (!st.anon) { let r = ''; try { const a = new Uint32Array(2); crypto.getRandomValues(a); r = a[0].toString(36) + a[1].toString(36); } catch (e) { r = String(performance.now()).replace('.', ''); } st.anon = 'a' + r.slice(0, 12) + Date.now().toString(36).slice(-6); }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode */ } };
keep();

const cap = () => window.Capacitor;
const platform = () => { const c = cap(); return c && c.isNativePlatform && c.isNativePlatform() ? (c.getPlatform ? c.getPlatform() : 'ios') : 'web'; };
let build = null;
(function () { try { const A = cap() && cap().Plugins && cap().Plugins.App; if (A && A.getInfo) A.getInfo().then(i => { build = i && (i.version + '(' + i.build + ')'); }).catch(() => {}); } catch (e) { /* web */ } })();
const today = () => new Date().toISOString().slice(0, 10);
// A local HTTP test must be as isolated as one loaded from disk. Capacitor serves the real app on localhost.
export const offlineReview = () => location.protocol === 'file:' || !!window.__MS_FAST || !!navigator.webdriver ||
  (platform() === 'web' && (['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.hostname.endsWith('.preview.chatgpt.site') || location.hostname.endsWith('--preview.chatgpt.site')));
const off = () => !CFG.url || !CFG.key || window.__MS_NO_STATS === true || (offlineReview() && !window.__MS_STATS);
const dry = offlineReview;

function post(table, row) {
  if (off()) return;
  if (window.__fbLog) window.__fbLog.push([table, row]);
  if (dry()) return;
  try {
    fetch(CFG.url + '/rest/v1/' + table, {
      method: 'POST', keepalive: true,
      headers: { apikey: CFG.key, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(Object.assign({ anon: st.anon, platform: platform(), build: build || null }, row))
    }).catch(() => {});
  } catch (e) { /* offline */ }
}

const modeOf = g => !g ? null : g.online ? 'online' : (g.meta && g.meta.daily) ? 'daily' : store_tour(g) ? 'tour' : 'solo';
function store_tour(g) { return !!(g && g.meta && g.meta.tour); }

export function trackOpen() {
  if (st.opened === today()) return;
  st.opened = today(); keep();
  post('shed_events', { kind: 'open' });
}

// a new deal: if the last game was still going, that was a quit part-way (where people give up is the key number)
export function trackStart(g, prev) {
  if (prev && prev.phase && prev.phase !== 'over' && !prev._fbEnd) post('shed_events', { kind: 'quit', mode: modeOf(prev), n: prev.turns || prev.turnCount || null });
  if (g) post('shed_events', { kind: 'start', mode: modeOf(g) });
}

export function trackEnd(g) {
  if (!g || g._fbEnd) return;
  g._fbEnd = true;
  if (modeOf(g) === 'tour') return;
  st.games++; keep();
  const lost = g.loser === 0, place = g.finished ? g.finished.indexOf(0) : -1;
  post('shed_events', { kind: 'end', mode: modeOf(g), n: place, data: { lost, players: g.players.length } });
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
    send({ rating, source: 'after_game', context: ctx(g) }, true);
  });
  const s = $('#fbSend');
  if (s) s.onclick = () => {
    const t = ($('#fbText').value || '').trim();
    if (t) send({ rating: rating || null, body: t, source: 'after_game', context: ctx(g) });
    box.innerHTML = '<p class="fbthanks">Thanks, that really helps.</p>';
  };
}

function ctx(g) {
  if (!g) return null;
  return { mode: modeOf(g), lost: g.loser === 0, players: g.players ? g.players.length : null, games: st.games };
}

function send(row, quiet) {
  post('shed_feedback', row);
  if (!quiet) { st.sent++; st.sentDay = today(); keep(); }
}

// Profile: Send feedback (any time). Optional email only if they want a reply.
export function buttonHTML() {
  return off() ? '' : '<div class="btns"><button class="btn" id="fbOpen">Send feedback</button></div>';
}

// Header button (one tap from any screen) and the Profile button both open the same form.
export function openFeedback(show, back) {
    show('<h2>Send feedback</h2><p>Anything at all: a bug, a rule we got wrong, something that felt slow or confusing, or what you loved. It goes straight to the person making Shiphead.</p>' +
      '<textarea id="fbBody" maxlength="2000" rows="5" placeholder="What happened, or what would make it better?"></textarea>' +
      '<p class="note">Or email <a href="mailto:hello@playshiphead.com">hello@playshiphead.com</a>.</p>' +
      '<label class="row"><span>Email (optional)<small>Only if you would like a reply</small></span></label><input id="fbEmail" type="email" maxlength="200" autocomplete="email" placeholder="you@example.com">' +
      '<div class="btns"><button class="btn" id="fbCancel">Cancel</button><button class="btn primary" id="fbGo">Send</button></div>');
    $('#fbCancel').onclick = back;
    $('#fbGo').onclick = () => {
      const body = ($('#fbBody').value || '').trim(), email = ($('#fbEmail').value || '').trim();
      if (!body) { $('#fbBody').focus(); return; }
      send({ body, email: /.+@.+\..+/.test(email) ? email : null, source: 'button', context: { games: st.games } });
      show('<h2>Thank you</h2><p>Got it. Every message is read.</p><div class="btns"><button class="btn primary" id="fbDone">Done</button></div>');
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
