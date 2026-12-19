import { store } from './state.js';
import SaveFields from '../savefields.js';
import { $, esc } from './dom.js';
import { showModal } from './sheets.js';
import { getTransport, syncRecordOwnership } from './online.js';
import CFG from '../online-config.js';
import { plugin, isNative } from './native.js';
import { returnToLobby } from './flow.js';

const canSignOut = () => !store.remote && (store.game?.meta?.lobby || store.game?.phase === 'over');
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
export const signedIn = () => isSaved() || !!getTransport().linked;
const needsCheck = () => !!get(DIRTY) || (!isSaved() && signedIn());
// Count cold launches only. A link, sign-in callback or first-run tutorial takes priority.
export function secondOpen() {
  if (!isNative() || !CFG.saveProgress || signedIn() || needsCheck()) return false;
  const key = 'ms.backupLaunch', previous = get(key);
  if (previous === 'offered') return false;
  return set(key, previous ? 'offered' : 'first') && previous === 'first';
}

export function offerBackup(back) {
  if (!signedIn() && !needsCheck()) showSaveFlow('signin', back);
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
  if (!CFG.saveProgress || signedIn() || needsCheck() || get(OFFER) || !p?.g) return '';
  return '<div class="savenudge" id="saveNudge"><span><b>Keep your record</b><small>Back up wins against friends and the computer.</small></span><button class="btn" id="saveGo">Sign in</button></div>';
}
export function wireSaveNudge(back) {
  const go = $('#saveNudge #saveGo');
  if (!go) return;
  set(OFFER, '1');
  go.onclick = () => showSaveFlow('signin', back);
}

export function saveCardHTML() {
  if (!CFG.saveProgress) return '';
  const saved = isSaved(), pending = needsCheck() || (saved && !get(OWNER));
  const title = pending ? 'Check your backup' : saved ? 'Record backed up' : 'Guest player';
  const detail = pending ? 'Your latest results are on this phone.' : saved ? 'Wins against friends and the computer' : 'Back up your games or restore a previous record.';
  return '<div class="savecard" id="saveCard"><span><b>' + title + '</b><small id="saveWho">' + detail +
    '</small></span>' + (pending ? '<button class="btn" id="saveRetry">Check</button>' :
    saved ? '' : '<div class="accountActions"><button class="btn primary" id="saveGo2">Sign up</button><button class="btn" id="svExisting">Sign in</button></div>') +
    (signedIn() ? '<button class="btn" id="signOutHere">Sign out</button>' : '') + '</div>';
}
export function wireSaveCard(back) {
  const go = $('#saveGo2'), retry = $('#saveRetry');
  const out = $('#signOutHere');
  if (out) out.onclick = () => signOutHere(back);
  if ($('#svExisting')) $('#svExisting').onclick = () => showSaveFlow('signin', back);
  if (go) go.onclick = () => showSaveFlow('save', back);
  if (retry) retry.onclick = async () => {
    retry.disabled = true;
    const t = getTransport();
    if (isSaved() && await resumeBackup()) return back();
    const a = await t.account().catch(() => null);
    if (!retry.isConnected) return;
    if (!a || a.anon || (isSaved() && get(OWNER) && t.uid !== get(OWNER))) return showSaveFlow('signin', back);
    await afterSignIn(back);
  };
  if (isSaved() || retry) {
    const who = $('#saveWho');
    getTransport().account().then(a => {
      if (!who?.isConnected) return;
      if (a && !a.anon) {
        if (a.email && !retry) {
          const change = document.createElement('button');
          change.className = 'linkbtn';
          change.textContent = 'Set or reset password';
          change.onclick = () => emailStep(true, back, '', 'reset', a.email);
          who.closest('.savecard').after(change);
        }
        who.textContent = [a.email, a.providers?.join(' · ')].filter(Boolean).join(' · ');
      } else {
        who.textContent = 'Sign in again to check your account.';
        if (!retry) {
          const button = document.createElement('button');
          button.className = 'btn';
          button.textContent = 'Sign in';
          button.onclick = () => showSaveFlow('signin', back);
          who.closest('.savecard').append(button);
        }
      }
    }).catch(() => {
      if (who?.isConnected) who.textContent = 'Connect to the internet to check your account.';
    });
  }
}
function message(title, text, done) {
  showModal('<h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="btns"><button class="btn primary" id="svDone">Done</button></div>');
  $('#svDone').onclick = done;
}

async function signOutHere(back) {
  const t = getTransport(), owner = get(OWNER);
  if (!isSaved() || !owner || owner !== t.uid || get(DIRTY) === 'conflict') {
    return message('Check your backup first', 'Open My account and check your backup or sign in again before signing out. Your games are still on this device.', back);
  }
  const game = store.game;
  if (!canSignOut()) {
    const online = !!store.remote, finished = game?.phase === 'over';
    const detail = finished ? 'Return home before signing out.' : online ?
      'You can rejoin from Play online under Your tables. The computer may play your turns while you’re away.' :
      game?.meta?.counted ? 'Signing out will clear your unfinished Daily Deal. Finish it first if you want it to count.' :
      'Returning home ends your current game. You’ll confirm sign-out separately.';
    const label = finished ? 'Return home' : online ? 'Leave for now' : game?.meta?.counted ? 'Return home' : 'End game';
    showModal('<h2>Leave the table first?</h2><p>' + detail + '</p><div class="btns"><button class="btn" id="outBack">Cancel</button><button class="btn primary" id="outLeave">' + label + '</button></div>');
    $('#outBack').onclick = back;
    $('#outLeave').onclick = () => {
      if (store.game !== game) return back();
      returnToLobby();
      signOutHere(back);
    };
    return;
  }
  const daily = Object.keys(localStorage).some(k => k.startsWith('ms.dailyResume.')) ?
    '<p>Any unfinished Daily Deal on this device will be lost.</p>' : '';
  showModal('<h2>Sign out on this device?</h2><p>We’ll back up your profiles first, then remove the local copy from this device. Your account stays active. Sign in again to restore your games.</p>' + daily + '<p class="note err" role="status" id="outNote"></p><div class="btns"><button class="btn" id="outBack">Cancel</button><button class="btn primary" id="outConfirm">Sign out</button></div>');
  $('#outBack').onclick = back;
  $('#outConfirm').onclick = async () => {
    const note = $('#outNote');
    $('#outConfirm').disabled = $('#outBack').disabled = true;
    note.textContent = 'Checking backup…';
    try {
      if (!canSignOut() || !owner || owner !== t.uid || !await backupSoon() || get(DIRTY) ||
          !note.isConnected || !canSignOut() || !await t.signOutHere(owner)) throw Error();
      set('ms.signedOutHere', '1');
      for (const key of Object.keys(localStorage)) if (key.startsWith('ms.dailyResume.')) set(key, null);
      for (const key of [...SaveFields.keys, OWNER, REV, SAVED, AUTH, DIRTY, 'ms.online.session', 'ms.fb']) set(key, null);
      location.reload();
    } catch {
      if (!note.isConnected) return;
      note.textContent = 'Could not confirm backup and sign-out. Your local record is still here.';
      $('#outBack').disabled = false;
    }
  };
}

export function showSaveFlow(mode, back) {
  const signin = mode === 'signin';
  showModal('<h2>' + (signin ? 'Sign in' : 'Sign up') + '</h2><p>' +
    (signin ? 'Use your existing account. Review your saved games before restoring them.' :
      'Create an account to back up every player profile on this phone, including games, wins and streaks.') + '</p>' +
    '<div class="saveChoices">' + (CFG.socialSignIn ?
      '<button class="btn" id="svApple">Continue with Apple</button><button class="btn" id="svGoogle">Continue with Google</button>' : '') +
    '<button class="btn" id="svPassword">Email and password</button>' +
    '<button class="btn" id="svMail">One-time email code</button></div>' +
    '<div class="saveLinks">' + (isSaved() ? '' : '<button class="linkbtn" id="svSwitch">' +
    (signin ? 'New here? Sign up' : 'Already have an account? Sign in') + '</button>') +
    '<button class="lnk" id="svBack">Not now</button></div><p class="legal"><a href="https://playshiphead.com/privacy" target="_blank" rel="noopener">Privacy policy</a></p>');
  $('#svBack').onclick = back;
  if ($('#svSwitch')) $('#svSwitch').onclick = () => showSaveFlow(signin ? 'save' : 'signin', back);
  const options = () => showSaveFlow(mode, back);
  $('#svMail').onclick = () => emailStep(signin, options, '', '', '', back);
  $('#svPassword').onclick = () => signin ? passwordForm(options, back) : emailStep(false, options, '', 'create', '', back);
  for (const name of ['Apple', 'Google']) {
    const b = $('#sv' + name);
    if (b) b.onclick = () => social(name.toLowerCase(), !signin, back);
  }
}

function passwordForm(back, done, owner = null, current = false) {
  const create = !!owner;
  showModal('<h2>' + (create ? 'Set a password' : 'Sign in with email') + '</h2>' +
    (create ? '<p>Your email is verified. Use at least 10 characters.</p>' : '') +
    '<form id="passForm">' + (create ? '' :
      '<label class="flab" for="passEmail">Email</label><div class="inp"><input type="email" autocomplete="username" id="passEmail" required></div>') +
    '<label class="flab" for="passEntry">' + (create ? 'New password' : 'Password') +
    '</label><div class="inp"><input type="password" required id="passEntry" autocomplete="' +
    (create ? 'new-password" minlength="10' : 'current-password') + '"></div>' +
    (create ? '<label class="flab" for="passConfirm">Confirm password</label><div class="inp"><input id="passConfirm" autocomplete="new-password" required type="password"></div>' :
      '<button type="button" class="linkbtn" id="passForgot">Forgot password?</button>') +
    '<div class="note err" role="status" id="passNote"></div><div class="btns"><button class="btn" type="button" id="passBack">' +
    (create ? 'Use codes instead' : 'Back') + '</button><button class="btn primary" id="passSubmit">' +
    (create ? 'Save password' : 'Sign in') + '</button></div></form>');
  const form = $('#passForm'), note = $('#passNote'), t = getTransport();
  const finish = current ? done : () => afterSignIn(done);
  $('#passBack').onclick = create ? finish : back;
  if (!create) $('#passForgot').onclick = () => emailStep(true, () => passwordForm(back, done), '', 'reset', $('#passEmail').value.trim(), done);
  form.onsubmit = async e => {
    e.preventDefault();
    if ($('#passSubmit').disabled) return;
    const password = $('#passEntry').value;
    if (create && password !== $('#passConfirm').value) {
      note.textContent = 'Passwords do not match.';
      return;
    }
    for (const el of form.elements) el.disabled = true;
    note.textContent = create ? 'Saving password…' : 'Signing in…';
    let r;
    try {
      r = create ? await t.setPassword(password, owner) :
        await t.passwordSignIn($('#passEmail').value.trim().toLowerCase(), password);
    } catch (err) { r = { error: err?.code === 'SECURITY_CHECK' ? err.message : 'Check your connection and try again.' }; }
    if (!form.isConnected) return;
    if (!r.ok) {
      note.textContent = signInMessage(r.error);
      for (const el of form.elements) el.disabled = false;
      return;
    }
    form.reset();
    if (create) return message('Password saved', 'Use your email and new password to sign in.', finish);
    await afterSignIn(done);
  };
}

function signInMessage(error) {
  return typeof error === 'string' && error && !/supabase|https?:\/\//i.test(error)
    ? error : 'Shiphead couldn’t complete that request. Please try again.';
}

function emailStep(signin, back, email = '', purpose = '', initial = '', done = back) {
  const verify = !!email;
  showModal('<h2>' + (verify ? 'Check your email' : purpose === 'reset' ? 'Reset password' : 'Continue with email') + '</h2><p>' +
    (verify ? 'Enter the code Shiphead sent to <b>' + esc(email) + '</b>. Look for an email from noreply@playshiphead.com.' :
      purpose ? 'Verify your email with a one-time code before choosing your password.' : 'We’ll email you a one-time code. No password needed.') + '</p><form id="svForm"><div class="inp">' +
    (verify ? '<input id="svCode" required inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{6,8}" placeholder="Enter code" aria-label="Code">' :
      '<input id="svEmail" required type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" aria-label="Email">') +
    '</div><div class="note err" id="svNote" role="status"></div><div class="btns"><button class="btn" type="button" id="svBack">Back</button><button type="submit" class="btn primary" id="svSend">' +
    (verify ? 'Confirm' : 'Send code') + '</button></div></form>');
  if (!verify) {
    $('#svEmail').value = initial;
    if (purpose === 'reset' && isSaved() && initial) $('#svEmail').readOnly = true;
  }
  $('#svBack').onclick = () => verify ? emailStep(signin, back, '', purpose, email, done) : back();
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
    } catch (err) { r = { error: err?.code === 'SECURITY_CHECK' ? err.message : 'Check your connection and try again.' }; }
    if (!form.isConnected) return;
    if (!r.ok) {
      note.textContent = signInMessage(r.error);
      b.disabled = false;
      $('#svBack').disabled = false;
      return;
    }
    if (!verify) return emailStep(signin, back, addr, purpose, initial, done);
    if (purpose) {
      if (isSaved() && t.uid === get(OWNER)) return passwordForm(back, done, t.uid, true);
      set(SAVED, null);
      set(DIRTY, 'check');
      return passwordForm(back, done, t.uid);
    }
    await afterSignIn(done);
  };
}

async function afterSignIn(done) {
  const t = getTransport(), uid = t.uid;
  syncRecordOwnership().catch(() => {});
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
      'Your results are on this phone. Open My account to check the backup.', done);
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
  const group = $('.saveChoices');
  if (!group || group.inert) return;
  group.inert = true;
  const redirect = native ? 'com.playshiphead.app://callback' : location.origin + location.pathname;
  try {
    // A linked login can exist before a player has chosen a cloud backup.
    if (t.linked && t.uid && !isSaved()) {
      const account = await t.account().catch(() => null);
      if (!group.isConnected) return;
      if (account && !account.anon) return afterSignIn(done);
      linking = false;
    }
    const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), v => v.toString(16).padStart(2, '0')).join('');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '');
    const url = await t.oauthUrl(provider, redirect, linking, challenge);
    if (!group.isConnected) return;
    if (!url || !set(AUTH, JSON.stringify({ verifier, provider, linking, at: Date.now() }))) throw Error();
    if (native) await plugin('Browser').open({ url, presentationStyle: 'popover' });
    else location.href = url;
  } catch (error) {
    if (!group.isConnected) return;
    set(AUTH, null);
    message('Could not start sign-in', error?.message === 'manual_linking_disabled' ?
      'This guest record cannot be linked right now. Try email or sign in to an existing account.' :
      'Your record is still on this phone. Try again or use an email code.', done);
  } finally {
    group.inert = false;
  }
}

export async function finishSocialReturn(url, done) {
  let request;
  try { request = JSON.parse(get(AUTH) || 'null'); } catch { return; }
  if (!request) return;
  set(AUTH, null);
  const response = new URL(url);
  const code = response.searchParams.get('code');
  const failure = response.searchParams.get('error_code') || new URLSearchParams(response.hash.slice(1)).get('error_code') || response.searchParams.get('error') ||
    new URLSearchParams(response.hash.slice(1)).get('error');
  if (!code && failure) {
    const linked = failure === 'identity_already_exists' || failure === 'email_exists';
    if (linked && request.linking && ['google','apple'].includes(request.provider) && Date.now()-request.at < 900000) {
      const label = request.provider === 'google' ? 'Google' : 'Apple';
      showModal('<h2>Welcome back</h2><p>You already have a Shiphead account. Sign in to review both records before choosing one. Your games on this phone are unchanged.</p><div class="saveChoices"><button class="btn primary" id="svRestore">Sign in with ' + label + '</button><button class="lnk" id="svBack">Not now</button></div>');
      $('#svRestore').onclick = () => social(request.provider, false, done);
      $('#svBack').onclick = done;
      return;
    }
    return message('Sign-in incomplete','Your games are still on this device. Try again or use an email code.',done);
  }
  const t = getTransport();
  const r = code && Date.now() - request.at < 900000 &&
    await t.finishOAuth(code, request.verifier, request.provider).catch(() => null);
  if (!r?.ok) return message('Could not sign in', 'Try again or choose Sign in if you already have an account.', done);
  await afterSignIn(done);
}
