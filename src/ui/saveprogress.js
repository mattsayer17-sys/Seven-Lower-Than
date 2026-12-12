// Save your progress (6 Dec). Play stays instant and anonymous; after a few games the player can add an email so their
// profiles, records, streaks, achievements and online head to head survive a new phone. The email gets a 6-digit code
// (no password). Marketing email only with the unticked box ticked, and the exact wording is kept as the record.
import { $, esc } from './dom.js';
import { hideModal, showModal } from './sheets.js';
import { getTransport } from './online.js';
import CFG from '../online-config.js';
import { plugin, isNative } from './native.js';

const SAVED = 'ms.saved'; // '1' once this device's progress is tied to an email
const NUDGE_OFF = 'ms.saveNudgeOff';
const OPT_IN = 'Send me Shiphead news and offers by email. Unsubscribe any time.';
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };

export const isSaved = () => get(SAVED) === '1';
const on = () => !!CFG.saveProgress;

// Everything this game keeps on the phone, except the sign-in itself.
function snapshot() {
  const out = {};
  try {
    for (const k of Object.keys(localStorage)) if (k.indexOf('ms.') === 0 && k !== 'ms.online.session' && k !== SAVED) out[k] = localStorage.getItem(k);
  } catch (e) { /* storage blocked */ }
  return out;
}
function restore(data) {
  try {
    for (const k of Object.keys(localStorage)) if (k.indexOf('ms.') === 0 && k !== 'ms.online.session') localStorage.removeItem(k);
    for (const k of Object.keys(data || {})) if (k.indexOf('ms.') === 0 && k !== 'ms.online.session') localStorage.setItem(k, data[k]);
  } catch (e) { /* storage blocked */ }
  set(SAVED, '1');
}

// Back up after each game once saved. Quietly does nothing offline; the next game tries again.
let pending = null;
export function backupSoon() {
  if (!isSaved()) return;
  clearTimeout(pending);
  pending = setTimeout(() => { getTransport().call({ op: 'save_put', data: snapshot() }).catch(() => {}); }, 1500);
}

// One line on the game-over sheet from the third game, until saved or waved away.
export function saveNudgeHTML(p) {
  if (!on() || isSaved() || get(NUDGE_OFF) === '1' || !p || p.g < 3) return '';
  return '<div class="savenudge" id="saveNudge"><span><b>Save your progress</b><small>Keep your record, streaks and friends if you change phone</small></span><button class="btn" id="saveGo">Save</button><button class="linkbtn" id="saveNo" aria-label="Not now">Not now</button></div>';
}
export function wireSaveNudge(back) {
  const go = $('#saveGo'), no = $('#saveNo');
  if (go) go.onclick = () => showSaveFlow('save', back);
  if (no) no.onclick = () => { set(NUDGE_OFF, '1'); const n = $('#saveNudge'); if (n) n.remove(); };
}

// The profile sheet's card: saved to an email, or the offer to save / sign in on this phone.
export function saveCardHTML() {
  if (!on()) return '';
  return '<div class="savecard" id="saveCard">' + (isSaved() ? '<span><b>Progress saved</b><small id="saveWho">Backed up after every game</small></span>' : '<span><b>Save your progress</b><small>Free. Keeps your record, streaks and friends if you change phone</small></span><button class="btn" id="saveGo2">Save</button>') + '</div>' + (isSaved() ? '' : '<p class="note" style="text-align:center;margin:4px 0 0"><button class="linkbtn" id="saveIn">Saved on another phone? Sign in</button></p>');
}
export function wireSaveCard(back) {
  const go = $('#saveGo2'), si = $('#saveIn');
  if (go) go.onclick = () => showSaveFlow('save', back);
  if (si) si.onclick = () => showSaveFlow('signin', back);
  if (isSaved()) getTransport().account().then(a => { const w = $('#saveWho'); if (w && a && a.email) w.textContent = a.email + ' · backed up after every game'; }).catch(() => {});
}

// mode 'save' adds an email to this phone's account; 'signin' brings saved progress onto this phone.
export function showSaveFlow(mode, back) {
  const t = getTransport();
  const done = back || hideModal;
  const signin = mode === 'signin';
  showModal('<h2>' + (signin ? 'Sign in' : 'Save your progress') + '</h2><p>' + (signin ? 'Enter the email you saved with. We will send a 6-digit code.' : 'Add your email and we will send a 6-digit code. No password. Your email is only used to save your progress unless you tick the box.') + '</p>'
    + '<div class="inp"><input id="svEmail" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" aria-label="Email"></div>'
    + (CFG.socialSignIn ? '<div class="btns socials"><button class="btn" id="svGoogle">Continue with Google</button><button class="btn" id="svApple">Continue with Apple</button></div><p class="note" style="text-align:center">or use your email</p>' : '')
    + (signin ? '' : '<label class="row optin"><input type="checkbox" id="svOpt"><span>' + esc(OPT_IN) + '</span></label>')
    + '<div class="note err" id="svNote" role="status"></div><div class="btns"><button class="btn" id="svBack">Not now</button><button class="btn primary" id="svSend">Send code</button></div>'
    + '<p class="legal">See our <a href="https://playshiphead.com/privacy" target="_blank" rel="noopener">privacy policy</a>.</p>');
  const gg = $('#svGoogle'), ap = $('#svApple');
  if (gg) gg.onclick = () => socialSignInStart('google', done);
  if (ap) ap.onclick = () => socialSignInStart('apple', done);
  $('#svBack').onclick = done;
  $('#svSend').onclick = async () => {
    const email = $('#svEmail').value.trim().toLowerCase();
    const note = $('#svNote');
    if (!emailOk(email)) { note.textContent = 'That email address does not look right'; return; }
    const opt = !signin && $('#svOpt').checked;
    $('#svSend').disabled = true;
    note.textContent = '';
    let r;
    try { r = signin ? await t.sendSignIn(email) : await t.addEmail(email); } catch (e) { r = { ok: false, error: "Can't reach the server. Check your connection" }; }
    if (!r.ok) { note.textContent = r.error; $('#svSend').disabled = false; return; }
    askCode(email, signin, opt, done);
  };
}

function askCode(email, signin, opt, done) {
  const t = getTransport();
  showModal('<h2>Check your email</h2><p>We sent a 6-digit code to <b>' + esc(email) + '</b>. It can take a minute, and may land in spam.</p>'
    + '<div class="inp"><input id="svCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456" aria-label="Code"></div>'
    + '<div class="note err" id="svNote" role="status"></div><div class="btns"><button class="btn" id="svBack">Back</button><button class="btn primary" id="svOk">Confirm</button></div>');
  $('#svBack').onclick = () => showSaveFlow(signin ? 'signin' : 'save', done);
  $('#svOk').onclick = async () => {
    const note = $('#svNote');
    $('#svOk').disabled = true;
    note.textContent = '';
    let r;
    try { r = await t.verifyCode(email, $('#svCode').value, signin ? 'email' : 'email_change'); } catch (e) { r = { ok: false, error: "Can't reach the server. Check your connection" }; }
    if (!r.ok) { note.textContent = r.error; $('#svOk').disabled = false; return; }
    if (signin) return afterSignIn(done);
    await t.call({ op: 'marketing', on: opt, wording: OPT_IN }).catch(() => {});
    const s = await t.call({ op: 'save_put', data: snapshot() }).catch(() => null);
    set(SAVED, '1');
    showModal('<h2>Saved</h2><p>Your progress is saved to <b>' + esc(email) + '</b>. It backs up after every game. On a new phone, choose Profile, then Sign in.</p>' + (s && s.status === 200 ? '' : '<p class="note">The first backup will finish after your next game.</p>') + '<div class="btns"><button class="btn primary" id="svDone">Done</button></div>');
    $('#svDone').onclick = done;
  };
}

async function afterSignIn(done) {
  const t = getTransport();
  let r = null;
  try { r = await t.call({ op: 'save_get' }); } catch (e) { r = null; }
  const save = r && r.status === 200 ? r.body.save : null;
  if (!save) {
    set(SAVED, '1');
    showModal('<h2>Signed in</h2><p>There was no saved progress on that account yet. This phone\'s progress will be saved to it from now on.</p><div class="btns"><button class="btn primary" id="svDone">Done</button></div>');
    $('#svDone').onclick = () => { backupSoon(); done(); };
    return;
  }
  showModal('<h2>Use your saved progress?</h2><p>This replaces the records and profiles on this phone with the ones you saved.</p><div class="btns"><button class="btn" id="svKeep">Keep this phone\'s</button><button class="btn primary" id="svUse">Use saved</button></div>');
  $('#svKeep').onclick = () => { set(SAVED, '1'); backupSoon(); done(); };
  $('#svUse').onclick = () => { restore(save); location.reload(); };
}

// Google or Apple (12 Dec). A phone that already has an anonymous account links the provider to it, so the progress
// stays. The provider page opens in the system browser on iPhone and comes back through the app's link; on the web
// it comes back to this page.
export async function socialSignInStart(provider, done) {
  const t = getTransport();
  const native = isNative();
  const redirect = native ? 'com.playshiphead.app://callback' : location.origin + location.pathname;
  let url = null;
  try { url = await t.oauthUrl(provider, redirect, true); } catch (e) { url = null; }
  if (!url) { showModal('<h2>Not available</h2><p>Sign-in could not start. Check your connection and try again.</p><div class="btns"><button class="btn primary" id="svDone">OK</button></div>'); $('#svDone').onclick = done || hideModal; return; }
  const B = plugin('Browser');
  if (native && B) await B.open({ url, presentationStyle: 'popover' });
  else location.href = url;
}

// Back from the provider with the tokens in the fragment (#access_token=...).
export async function finishSocialReturn(fragment, done) {
  const t = getTransport();
  const r = await t.finishOAuth(fragment).catch(() => ({ ok: false, error: "Can't reach the server. Check your connection" }));
  if (!r.ok) { showModal('<h2>Sign-in</h2><p>' + esc(r.error) + '</p><div class="btns"><button class="btn primary" id="svDone">OK</button></div>'); $('#svDone').onclick = done || hideModal; return; }
  await afterSignIn(done || hideModal);
}
