import SaveFields from '../savefields.js';
import { $, esc } from './dom.js';
import { showModal } from './sheets.js';
import { getTransport } from './online.js';
import CFG from '../online-config.js';
import { plugin, isNative } from './native.js';

const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
const set = (key, value) => {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch { return false; }
};
const SAVED = 'ms.saved', OWNER = 'ms.backupOwner', REV = 'ms.backupRevision';
const DIRTY = 'ms.backupPending', OFFER = 'ms.saveNudgeOff', AUTH = 'ms.signinRequest';
export const isSaved = () => get(SAVED) === '1';
// Count cold launches only. A link, sign-in callback or first-run tutorial takes priority.
export function secondOpen() {
  if (!isNative() || !CFG.saveProgress || isSaved()) return false;
  const key = 'ms.backupLaunch', previous = get(key);
  if (previous === 'offered') return false;
  return set(key, previous ? 'offered' : 'first') && previous === 'first';
}

export function offerBackup(back) {
  if (!isSaved()) showSaveFlow('save', back);
}
const snapshot = () => SaveFields.portable(Object.fromEntries(SaveFields.keys.map(k => [k, get(k)])));
function valid(data) {
  try {
    const p = JSON.parse(data['ms.profiles']);
    return p.list.some(x => x.id === p.cur) && p.list.every(x => x.h2h && x.flags && x.ach && x.daily);
  } catch { return false; }
}
function restore(data) {
  if (!valid(data)) return false;
  const prev = snapshot();
  for (const k of SaveFields.keys) {
    if (!set(k, data[k])) {
      for (const key of SaveFields.keys) set(key, prev[key]);
      return false;
    }
  }
  return true;
}
function bind(uid, at) {
  set(OWNER, uid);
  set(REV, at);
  set(SAVED, '1');
}

// Only write against a version the player has actually seen. A timeout or a
// failed read must never be mistaken for an empty account.
let writing = null, change = 0;
async function flush() {
  const t = getTransport(), uid = t.uid;
  while (isSaved() && get(DIRTY) && uid && uid === get(OWNER) && t.uid === uid) {
    const data = snapshot(), start = change;
    if (!valid(data)) return false;
    const r = await t.call({ op: 'save_put', expected: get(REV), data }).catch(() => null);
    if (get(OWNER) !== uid || t.uid !== uid || !isSaved()) return false;
    if (r?.status === 409) { set(DIRTY, 'conflict'); return false; }
    if (r?.status !== 200 || !r.body?.ok || !r.body.at) return false;
    set(REV, r.body.at);
    if (start === change) set(DIRTY, null);
  }
  return !get(DIRTY);
}
export function resumeBackup() {
  if (!isSaved() || !get(DIRTY) || get(DIRTY) === 'conflict') return;
  return writing ||= flush().finally(() => { writing = null; });
}
export function backupSoon() {
  if (!isSaved() || get(DIRTY) === 'conflict') return;
  change++;
  set(DIRTY, 'pending');
  return resumeBackup();
}

export function saveNudgeHTML(p) {
  if (!CFG.saveProgress || isSaved() || get(OFFER) || !p?.g) return '';
  return '<div class="savenudge" id="saveNudge"><span><b>Keep your record</b><small>Back up wins against friends and the computer.</small></span><button class="btn" id="saveGo">Sign in</button></div>';
}
export function wireSaveNudge(back) {
  const go = $('#saveNudge #saveGo');
  if (!go) return;
  set(OFFER, '1');
  go.onclick = () => showSaveFlow('save', back);
}

export function saveCardHTML() {
  if (!CFG.saveProgress) return '';
  const saved = isSaved(), pending = get(DIRTY) || (saved && !get(OWNER));
  const title = pending ? 'Check your backup' : saved ? 'Record backed up' : 'Keep your record';
  const detail = pending ? 'Your latest results are on this phone.' : saved ? 'Wins against friends and the computer' : 'Sign in to back up your wins and streaks.';
  return '<div class="savecard" id="saveCard"><span><b>' + title + '</b><small id="saveWho">' + detail +
    '</small></span>' + (pending ? '<button class="btn" id="saveRetry">Check</button>' :
    saved ? '' : '<button class="btn" id="saveGo2">Sign in</button>') + '</div>';
}
export function wireSaveCard(back) {
  const go = $('#saveGo2'), retry = $('#saveRetry');
  if (go) go.onclick = () => showSaveFlow('save', back);
  if (retry) retry.onclick = async () => {
    retry.disabled = true;
    const t = getTransport();
    if (await resumeBackup()) return back();
    const a = await t.account().catch(() => null);
    if (!retry.isConnected) return;
    if (!a || a.anon || (isSaved() && get(OWNER) && t.uid !== get(OWNER))) return showSaveFlow('signin', back);
    await afterSignIn(back);
  };
  if (isSaved() && !retry) {
    const who = $('#saveWho');
    getTransport().account().then(a => {
      if (who?.isConnected && a?.email && !a.anon) who.textContent = a.email;
    }).catch(() => {});
  }
}
function message(title, text, done) {
  showModal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="btns"><button class="btn primary" id="svDone">Done</button></div>');
  $('#svDone').onclick = done;
}

function showSaveFlow(mode, back) {
  const signin = mode === 'signin';
  showModal('<h2>' + (signin ? 'Restore a record' : 'Keep your record') + '</h2><p>' +
    (signin ? 'Use the account you saved with. You can review the record before restoring it.' :
      'Back up all player profiles on this phone, including wins, streaks and your record against each opponent.') + '</p>' +
    '<div class="saveChoices">' + (CFG.socialSignIn ?
      '<button class="btn" id="svApple">Continue with Apple</button><button class="btn" id="svGoogle">Continue with Google</button>' : '') +
    '<button class="btn" id="svMail">Continue with email</button></div>' +
    '<div class="saveLinks">' + (isSaved() ? '' : '<button class="linkbtn" id="svSwitch">' +
    (signin ? 'Back up this phone instead' : 'Already saved? Restore your record') + '</button>') +
    '<button class="lnk" id="svBack">Not now</button></div><p class="legal"><a href="https://playshiphead.com/privacy" target="_blank" rel="noopener">Privacy policy</a></p>');
  $('#svBack').onclick = back;
  if ($('#svSwitch')) $('#svSwitch').onclick = () => showSaveFlow(signin ? 'save' : 'signin', back);
  $('#svMail').onclick = () => emailStep(signin, back);
  for (const name of ['Apple', 'Google']) {
    const b = $('#sv' + name);
    if (b) b.onclick = () => social(name.toLowerCase(), !signin, back);
  }
}

function emailStep(signin, back, email = '') {
  const verify = !!email;
  showModal('<h2>' + (verify ? 'Check your email' : 'Continue with email') + '</h2><p>' +
    (verify ? 'Enter the code sent to <b>' + esc(email) + '</b>.' :
      'We’ll email you a one-time code. No password needed.') + '</p><form id="svForm"><div class="inp">' +
    (verify ? '<input id="svCode" required inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}" placeholder="Enter code" aria-label="Code">' :
      '<input id="svEmail" required type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" aria-label="Email">') +
    '</div><div class="note err" id="svNote" role="status"></div><div class="btns"><button class="btn" type="button" id="svBack">Back</button><button type="submit" class="btn primary" id="svSend">' +
    (verify ? 'Confirm' : 'Send code') + '</button></div></form>');
  $('#svBack').onclick = () => verify ? emailStep(signin, back) : showSaveFlow(signin ? 'signin' : 'save', back);
  const form = $('#svForm');
  form.onsubmit = async e => {
    e.preventDefault();
    const t = getTransport(), b = $('#svSend'), note = $('#svNote');
    if (b.disabled) return;
    const addr = email || $('#svEmail').value.trim().toLowerCase();
    b.disabled = true;
    $('#svBack').disabled = true;
    note.textContent = verify ? 'Checking code…' : 'Sending code…';
    let r;
    try {
      r = verify ? await t.verifyCode(addr, $('#svCode').value, signin ? 'email' : 'email_change') :
        signin ? await t.sendSignIn(addr) : await t.addEmail(addr);
    } catch { r = { error: 'Check your connection and try again.' }; }
    if (!form.isConnected) return;
    if (!r.ok) {
      note.textContent = r.error;
      b.disabled = false;
      $('#svBack').disabled = false;
      return;
    }
    if (!verify) return emailStep(signin, back, addr);
    await afterSignIn(back);
  };
}

async function afterSignIn(done) {
  const t = getTransport(), uid = t.uid;
  set(SAVED, null);
  set(DIRTY, 'check');
  showModal('<h2>Checking your record</h2><p role="status">Looking for an existing backup…</p>');
  const r = await t.call({ op: 'save_get' }).catch(() => null);
  if (!uid || t.uid !== uid || r?.status !== 200 || !r.body?.ok || r.body.save === undefined ||
      (r.body.save !== null && (!valid(r.body.save) || !r.body.at))) {
    showModal('<h2>Backup not checked</h2><p>Your results are still on this phone. Nothing has been overwritten.</p><div class="btns"><button class="btn" id="svBack">Not now</button><button class="btn primary" id="svRetry">Retry</button></div>');
    $('#svRetry').onclick = () => afterSignIn(done);
    $('#svBack').onclick = done;
    return;
  }
  const upload = async () => {
    bind(uid, r.body.at);
    set(DIRTY, null);
    const ok = await backupSoon();
    message(ok ? 'Record backed up' : 'Backup pending', ok ?
      'Your results are saved. Future games will back up automatically.' :
      'Your results are on this phone. Open My record to check the backup.', done);
  };
  if (r.body.save === null) return upload();
  const summary = data => {
    const p = JSON.parse(data['ms.profiles']);
    const me = p.list.find(x => x.id === p.cur);
    return esc(me.name) + ' · ' + Number(me.w) + ' wins in ' + Number(me.g) + ' games';
  };
  showModal('<h2>Choose your record</h2><p>Saved account<br><b>' + summary(r.body.save) +
    '</b></p><p>This phone<br><b>' + summary(snapshot()) +
    '</b></p><p>Restoring replaces all profiles on this phone. Records won’t be combined.</p><div class="saveChoices"><button class="btn primary" id="svUse">Restore saved record</button><button class="btn" id="svKeep">Replace backup with this phone</button><button class="lnk" id="svBack">Not now</button></div>');
  $('#svBack').onclick = done;
  $('#svKeep').onclick = () => {
    showModal('<h2>Replace your backup?</h2><p>All saved profiles will be replaced by the ones on this phone. This can’t be undone.</p><div class="btns"><button class="btn" id="svBack">Cancel</button><button class="btn primary" id="svReplace">Replace</button></div>');
    $('#svBack').onclick = () => afterSignIn(done);
    $('#svReplace').onclick = e => { e.currentTarget.disabled = true; upload(); };
  };
  $('#svUse').onclick = () => {
    if (!restore(r.body.save)) return message('Restore failed', 'Check the space available on your phone.', done);
    bind(uid, r.body.at);
    set(DIRTY, null);
    location.reload();
  };
}

async function social(provider, linking, done) {
  const t = getTransport(), native = isNative();
  const redirect = native ? 'com.playshiphead.app://callback' : location.origin + location.pathname;
  try {
    const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
    const url = await t.oauthUrl(provider, redirect, linking, challenge);
    if (!url || !set(AUTH, JSON.stringify({ verifier, at: Date.now() }))) throw Error();
    if (native) await plugin('Browser').open({ url, presentationStyle: 'popover' });
    else location.href = url;
  } catch {
    message('Sign-in unavailable', 'Check your connection or try email instead.', done);
  }
}

export async function finishSocialReturn(url, done) {
  let request;
  try { request = JSON.parse(get(AUTH) || 'null'); } catch { return; }
  if (!request) return;
  set(AUTH, null);
  const code = new URL(url).searchParams.get('code');
  const t = getTransport();
  const r = code && Date.now() - request.at < 900000 &&
    await t.finishOAuth(code, request.verifier).catch(() => null);
  if (!r?.ok) return message('Could not sign in', 'Try again or choose Restore if you already saved a record.', done);
  await afterSignIn(done);
}
