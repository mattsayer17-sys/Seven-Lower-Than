import { tableStory, currentSet } from './table-story.mjs';
import { tableWin } from './tablewin.mjs';
import { fxOn } from './fx.js';
import { outcome, lossDetail } from './outcome.js';
import { lastCard } from './last-card.js';
import { wireReplay } from './replay.js';
import Shed from '../engine.js';
import Meta from '../rules-meta.js';
import { $, esc } from './dom.js';
import { celebration } from './collection.js';
import { FAST, ordinal, save, store } from './state.js';
import { render } from './render.js';
import { SFX, setSound } from './audio.js';
import { RSYM } from './cards.js';
import { newGame } from './flow.js';
import { honour, formLine } from './cup.mjs';
import { finalAwardsHTML, keyName, prof, scoreName, recordGame, rivalryHTML, syncRivals, voyageResultHTML } from './profile.js';
import { saveNudgeHTML, wireSaveNudge } from './saveprogress.js';
import { headerDot, resultHTML, submitDaily, wireResult } from './dailyshow.js';
import { showHome } from './home.js';
import { showSetup } from './setup.js';
import { fetchRivals, playerSheet, showOnline, wireRematch } from './online.js';
import { hideWelcome, showWelcome } from './welcome.js';
import { hideTableRules } from './tablerules.js';
import { beforeNextDeal, endLineHTML, gameEnded, wireEndLine } from './ads.js';
import { askHTML, trackEnd, wireAsk } from './feedback.js';

// ---------- sheets ----------
// A sheet may set m.onchange / m.onclick. They are cleared whenever a sheet opens or closes,
// so a handler from an earlier sheet never runs against a later one.
let returnTo = null;
const walking = () => $('#app').classList.contains('walk');
const seen = () => !$('#modal').classList.contains('hidden');

// buttons that act as a choice report which one is chosen
export function syncPressed() {
  document.querySelectorAll('#modal .seg button, #modal .sw button').forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('on'))));
}

function showModal(html) {
  hideTableRules(true);
  hideWelcome(true);
  $('#fx .tableWin')?.remove();
  const m = $('#modal');
  if (!seen() && !walking()) returnTo = document.activeElement;
  m.onchange = null;
  m.onclick = null;
  m.innerHTML = '<div class="sheet">' + html + '</div>';
  m.classList.remove('hidden');
  syncPressed();
  if (walking()) return;
  // a sheet is a dialog: named by its heading, the page behind it is switched off, focus moves in
  const sh = m.firstChild, h = sh.querySelector('h2');
  sh.setAttribute('role', 'dialog');
  sh.setAttribute('aria-modal', 'true');
  sh.tabIndex = -1;
  if (h) { h.id = 'sheetTitle'; sh.setAttribute('aria-labelledby', 'sheetTitle'); }
  ['header', '#table'].forEach(s => { const e = $(s); if (e) e.inert = true; });
  sh.focus({ preventScroll: true });
}

function hideModal() {
  $('#fx .tableWin')?.remove();
  const m = $('#modal');
  m.onchange = null;
  m.onclick = null;
  m.classList.add('hidden');
  ['header', '#table'].forEach(s => { const e = $(s); if (e) e.inert = false; });
  const r = returnTo;
  returnTo = null;
  if (r && r.isConnected && r.focus && !walking()) r.focus({ preventScroll: true });
}

// Escape closes a sheet the way its own Back / Keep playing / Close button would. Pressed state follows clicks.
function initDialogs() {
  const m = $('#modal');
  const after = () => setTimeout(syncPressed, 0);
  m.addEventListener('click', after);
  m.addEventListener('change', after);
  // Tab and Shift+Tab wrap round inside an open sheet, so focus never drops out to the page behind
  document.addEventListener('keydown', e => {
    if (document.querySelector('.replayPlayer, .securityCheck[open]') || e.key !== 'Tab' || !seen() || walking()) return;
    const f = [...m.querySelectorAll('button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent !== null && x.tabIndex >= 0);
    if (!f.length) return;
    const first = f[0],
      last = f[f.length - 1],
      a = document.activeElement;
    if (e.shiftKey && (a === first || !m.contains(a))) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && (a === last || !m.contains(a))) { e.preventDefault(); first.focus(); }
  });
  document.addEventListener('keydown', e => {
    if (document.querySelector('.replayPlayer, .securityCheck[open]') || e.key !== 'Escape' || !seen() || walking()) return;
    if (m.querySelector('#firstNameForm')) { e.preventDefault(); $('#firstName').blur(); return; }
    const deletion = m.querySelector('#dNo,#dDone');
    if (deletion) { e.preventDefault(); deletion.click(); return; }
    if (m.querySelector('#toResults')) { e.preventDefault(); $('#toResults').click(); return; }
    if (m.querySelector('#again')) { e.preventDefault(); return; }
    const b = ['#setX', '#svBack', '#svDone', '#qBack', '#stayGame', '#dX', '#dClose', '#pmDone', '#tblLeave', '#rClose', '#lClose', '#lgClose', '#pClose', '#olClose', '#lvStay'].map(s => m.querySelector(s)).find(Boolean);
    e.preventDefault();
    if (b) b.click(); else if (!m.querySelector('.club')) hideModal();
  });
}

function showOver() {
  const g = store.game;
  Object.assign(g, Shed.finalResult(g));
  if (g.stalemate) {
    // A no-contest must never create stats, streaks, a Daily score or a winner.
    const message = g.legacyRanked ?
      'This app gives no win or loss. The older online server may still count this game in your head-to-head record.' :
      'No final result was received. Your record stays the same.';
    showModal('<h2>Game interrupted</h2><p>' + message + '</p>' +
      '<div class="btns"><button id="again" class="btn primary">' + (g.online ? 'Rematch' : 'Play again') +
      '</button><button id="setup" class="btn">' + (g.online ? 'Back to online' : 'Home') + '</button></div>');
    $('#again').onclick = g.online ? showOnline : () => newGame();
    $('#setup').onclick = g.online ? showOnline : showHome;
    if (g.online) wireRematch();
    return;
  }
  const meIdx = g.finished.indexOf(0),
    youMouse = g.loser === 0;
  recordGame(g, meIdx, youMouse);
  if (g.meta && g.meta.daily && g.meta.counted && !g._dailySent) { g._dailySent = 1; submitDaily(g.meta.daily, prof().daily[g.meta.daily]); headerDot(); }
  gameEnded(g);
  trackEnd(g);
  (youMouse ? SFX.lose : SFX.win)();
  const rivalKey = g.players.length === 2 && !g.meta?.daily && (g.online ? 'h:'+g.seats?.[1] : g.meta?.keys?.[0]);
  const form = prof().h2h[rivalKey]?.form;
  const highlight = honour(g);
  const note = s => s ? '<p class="note">'+esc(s)+'</p>' : '';
  const summary = note(highlight) + note(g.cupLine) + note(form && Math.abs(form.run)>1 && !g.left?.length ? formLine(form)+' against '+g.players[1].name : '');
  const result = youMouse ? 'mouse' : meIdx === 0 ? 'win' : 'safe';
  const me = g.players[0];
  const sub = youMouse ? lossDetail(me.hand.length + me.up.length + me.down.length) :
    (meIdx === 0 ? 'You were first out. ' : '') + g.players[g.loser].name + ' is the Shiphead.';
  const rows = g.finished.map((id, i) => '<div class="place' + (id === 0 ? ' me' : '') + '"><span>' + (i === g.finished.length - 1 ? 'Last' : ordinal(i + 1)) + '</span><b>' + esc(id === 0 ? scoreName() : g.players[id].name) + '</b></div>').join('');
  // Match detail is optional and uses only the public actions seen at this table.
  const stats = g.online && g.roundStats?.length === g.players.length && !g.left?.length
    ? '<details class="fold"><summary>Match stats</summary>' + g.finished.map(i=>{
      const r = g.roundStats[i];
      return '<div class="row"><span>'+esc(i===0 ? scoreName() : g.players[i].name)+
        '<small>Burns '+Number(r.burns)+' · Skips '+Number(r.skips)+' · Biggest pickup '+Number(r.biggest)+'</small></span></div>';
    }).join('')+'</details>' : '';
  const dealAgain = async ev => {
    const b = ev.currentTarget;
    if (b.dataset.busy) return;
    b.dataset.busy = '1';
    await beforeNextDeal();
    if (b.isConnected && seen() && store.game === g) newGame();
  };
  const results = () => {
    if (store.game !== g) return;
    const dh = g.meta && g.meta.daily ? resultHTML(g.meta.daily, g.meta.counted) : '';
    // fairness, after a solo game: see the cards the computer players were holding (decision 6 Dec)
    const SUIT = { S: '♠', H: '♥', D: '♦', C: '♣' };
    const nm = c => c.rank + (SUIT[c.suit] || '');
    const left = g.online ? [] : g.players.map((p, i) => ({ p, i, cards: p.hand.concat(p.up, p.down) })).filter(x => x.i > 0 && x.cards.length);
    const hands = left.length ? '<details class="fold hands"><summary>Show hands</summary>' + left.map(x => '<div class="row"><span><b>' + esc(x.p.name) + '</b><small>' + x.cards.map(nm).join('  ') + '</small></span></div>').join('') + '</details>' : '';
    // the Daily leads with its own result (Wordle-style), not the ordinary end-of-game sheet
    const recap = g.online ? '' : '<div class="recap"><span><b>' + g.turns + '</b>Table turns</span><span><b>' + (g._ach?.burns || 0) + '</b>Your burns</span></div>';
    const banner = outcome(result, sub);
    const practice = '<p class="dkick">Practice</p>' + banner;
    const key = !g.online && !dh && g.players.length === 2 && g.meta?.keys?.[0];
    const score = key && prof().h2h[key];
    const record = score ? '<div class="soloScore"><small>Head-to-head wins</small><span>' + esc(scoreName()) + ' <b>' +
      Number(score.w) + ' – ' + Number(score.l) + '</b> ' + esc(keyName(key)) + '</span></div>' : rows;
    const body = dh ? (g.meta.counted ? '' : practice) + dh + finalAwardsHTML(g) + hands : banner + summary + finalAwardsHTML(g) + recap + record + stats + hands + rivalryHTML(g);
    // askHTML records a prompt, so only call it when the player will see it.
    const extra = saveNudgeHTML(prof()) || (g.online || dh ? '' : endLineHTML(g) || askHTML(g));
    const actions = '<div class="btns stick resultActions"><button class="btn primary" id="again">' +
      (g.online ? 'Rematch' : dh ? 'New game' : form?.run < 0 ? 'Revenge match' : 'Play again') + '</button>' +
      (g.online ? '' : '<button class="btn" id="endHome">Home</button>') +
      '<button class="btn" id="setup">' + (g.online ? 'Back to online' : 'Setup') + '</button></div>';
    showModal(body + voyageResultHTML(g) + extra + actions);
    wireReplay($('.resultActions'), lastCard(g, prof()?.name));
    // an ad break, when one is due, comes here: after the tap on Play again and before the deal, so it never meets a card tap
    $('#again').onclick = g.online ? showOnline : dealAgain;
    if (!g.online) $('#endHome').onclick = showHome;
    $('#setup').onclick = () => showSetup('game', g.online ? showOnline : showHome);
    wireSaveNudge(showHome);
    wireAsk(g);
    wireEndLine(() => { const el = $('#modal .adline'); if (el) el.outerHTML = endLineHTML(g) || ''; wireEndLine(); });
    if (g.online) wireRematch();
    // the device counted this game already; the server's tally replaces it, so both phones agree
    if (g.online && g.seats) syncRivals(g.seats.slice(1).filter((_, j) => !g.bots?.includes(j + 1)), () => {
      if (store.game !== g || !$('#again')) return;
      const old = $('#rivals'), html = rivalryHTML(g);
      if (old) old.outerHTML = html || '';
      else if (html && $('#modal .btns')) $('#modal .btns').insertAdjacentHTML('beforebegin', html);
    });
    if (g.meta && g.meta.daily) wireResult(g.meta.daily);
  };
  if (FAST) return results();
  const daily = g.meta?.daily;
  const mine = !g.left?.length && g.roundStats?.[0];
  const close = g.players.length === 2 && !g.left?.length && !g.stalemate &&
    g.players[g.loser].hand.length + g.players[g.loser].up.length + g.players[g.loser].down.length === 1;
  const moment = tableStory(g, scoreName()) || (close && (youMouse ?
    'You were one card from winning.' : g.players[1].name + ' had just one card left.')) || (!youMouse && highlight && !highlight.startsWith('Bin Collector') && highlight) ||
    (mine?.burns ? 'You burned the pile ' + (mine.burns === 1 ? 'once' : mine.burns + ' times') :
      mine?.biggest ? 'Your biggest pickup was ' + mine.biggest + (mine.biggest === 1 ? ' card.' : ' cards.') :
      mine?.stingerPlays ? 'You played ' + mine.stingerPlays + (mine.stingerPlays === 1 ? ' stinger.' : ' stingers.') :
      youMouse ? sub : ordinal(meIdx + 1) + ' out of ' + g.players.length);
  const winner = g.finished[0];
  const winnerName = winner === 0 ? scoreName() : g.players[winner].name;
  const headline = winner === 0 && winnerName === 'You' ? 'You win!' : winnerName + ' wins!';
  const tally = currentSet(g, prof().h2h[rivalKey]?.duel);
  const setOver = tally && Math.max(...tally) === 2;
  const decider = tally && tally[0] === 1 && tally[1] === 1;
  const title = setOver ? (winner === 0 ? 'You won the set!' : 'You lost the set') : youMouse ? 'You lost this hand' : result === 'win' ? 'You win!' : 'You’re safe!';
  const badge = tally ? 'Best of 3 · On this device' : daily ? (g.meta.counted ? 'Daily Deal' : 'Practice') :
    youMouse ? 'Result' : meIdx === 0 ? 'First out' : ordinal(meIdx + 1) + ' out';
  const play = g.online ? (store.remote?.code ? '<button class="btn primary" id="instantRematch">Rematch</button>' : '') :
    '<button class="btn primary" id="soloAgain">' + (daily ? 'New game' : 'Play again') + '</button>';
  const extras = note(g.cupLine) + finalAwardsHTML(g) + voyageResultHTML(g);
  const honours = extras ? '<details id="endHonours"><summary>Awards and progress</summary>' + extras + '</details>' : '';
  showModal('<div class="endStory"><div class="endBadge">' + badge + '</div><h2>' + title + '</h2>' +
    '<p>' + esc(moment) + '</p>' + honours +
    '</div><div class="finishButtons">' + play +
    '<button class="btn" id="toResults">View results</button><button class="btn" id="endExit">' +
    (g.online ? 'Online' : 'Home') + '</button></div>');
  const motion = fxOn() ? store.settings.motion : 'off';
  if (!youMouse) tableWin($('#fx'), celebration().colors, motion, result);
  // Keep the player controls in their own layout, independent of the announcement.
  const crown = document.createElement('div');
  crown.className = 'finishCrown ' + result;
  crown.setAttribute('aria-hidden', 'true');
  crown.innerHTML = '<strong>' + esc(headline) + '</strong>';
  if (tally) {
    crown.innerHTML += '<div class="finishScore"><small>Best of 3 · Game ' + (tally[0]+tally[1]) + ' · ' +
      (setOver ? 'Set complete' : decider ? 'Decider next' : 'First to 2') + '</small><div><span>' +
      esc(scoreName()) + '</span><b>' + tally[0] + '</b>–<b>' + tally[1] + '</b><span>' +
      esc(g.players[1].name) + '</span></div></div>';
  }
  if (tally && g.seats?.[1]) {
    const record = document.createElement('div');
    record.className = 'careerRecord';
    record.setAttribute('aria-live','polite');
    record.textContent = 'Set score on this device';
    $('.endStory p').after(record);
    const opponent = g.seats[1];
    // Only label server-confirmed results as head-to-head history.
    fetchRivals([opponent]).then(scores => {
      if (!record.isConnected || g !== store.game) return;
      const h = scores?.[opponent];
      if (Number.isInteger(h?.w) && Number.isInteger(h?.l) && h.w+h.l>0)
        record.textContent = 'Head-to-head · ' + (h.w === h.l ? 'All square' :
          h.w > h.l ? 'You lead' : g.players[1].name + ' leads') +
          ' ' + Math.max(h.w,h.l) + '–' + Math.min(h.w,h.l) + ' · Set on this device';
    });
  }
  if (winner === 0 && !setOver) $('.endStory h2').classList.add('hidden');
  if (window.innerHeight <= 620) $('.endStory').prepend(crown);
  else $('#modal').append(crown);
  $('#sheetTitle').setAttribute('aria-label', headline + ' ' + title + (tally ?
    ' Local set. ' + scoreName() + ' ' + tally[0] + ', ' + g.players[1].name + ' ' + tally[1] + (decider ? '. Decider next' : setOver ? '. Set complete' : '. First to two') : ''));
  if (motion !== 'off' && crown.animate) {
    const ms = motion === 'fast' ? 240 : 520;
    $('.endStory p').animate([{opacity:0,transform:'translateY(6px)'},{}],
      {duration:ms*.6,delay:ms*.65,fill:'backwards',easing:'ease-out'});
    crown.firstChild.animate([{transform:'scale(.48)',opacity:0},{transform:'scale(1.09)',offset:.66},{}],
      {duration:ms,easing:'ease-out'});
    if (tally) {
      const score = crown.lastChild;
      score.animate([{transform:'translateY(12px)',opacity:0},{}],{duration:ms*.6,delay:ms*1.5,fill:'backwards'});
      const point = score.querySelectorAll('b')[winner];
      const old = document.createElement('em');
      old.textContent = tally[winner]-1;
      point.append(old);
      old.animate([{opacity:1},{opacity:0,transform:'translateY(-100%)'}],
        {duration:ms*.45,delay:ms*2.3,fill:'both'});
      point.animate([{transform:'scale(1)'},{transform:'scale(1.22)'},{}],{duration:ms*.7,delay:ms*2.4});
    }
  }
  const solo = $('#soloAgain'), instant = $('#instantRematch');
  if (solo) solo.onclick = dealAgain;
  $('#toResults').onclick = () => { if (!solo?.dataset.busy) results(); };
  $('#endExit').onclick = g.online ? showOnline : showHome;
  if (instant) wireRematch(true);
}

function showLegend() {
  const r = store.game.rules;
  const order = Shed.RANK_LIST.filter(k => !r.ranks[k].effect).sort((a, b) => r.ranks[a].power - r.ranks[b].power || Shed.RANK_LIST.indexOf(a) - Shed.RANK_LIST.indexOf(b));
  const sp = Shed.actionRanks(r);
  // action cards as small card tiles: the rank, its symbol, and one short line; house rules are tagged
  const tiles = sp.map(k => {
    const e = r.ranks[k].effect, h = r.format!=='extreme' && !!Meta.nonStandardHint(r, k);
    return '<div class="rl-tile' + (h ? ' house' : '') + '"><div class="rl-card' + (Shed.RANK_LIST.indexOf(k) > 9 ? ' court' : '') + '"><b>' + k + '</b>' + (RSYM[e] ? '<span class="rl-sym ' + e + '">' + RSYM[e] + '</span>' : '') + '</div><div class="rl-txt">' + esc(Meta.effectText(r, k)) + (h ? '<span class="htag">HOUSE</span>' : '') + '</div></div>';
  }).join('') || '<p class="legend-std">No action cards on this table.</p>';
  const std = Meta.isStandard(r);
  const off = Meta.houseLines(r).filter(l => / is a plain card here$| does not burn$/.test(l));
  const steps = '<div class="rl-steps"><div><span>1</span>Lowest ordinary card starts</div><div><span>2</span>Play equal or higher</div><div><span>3</span>' + (r.fourOfAKindBurns ? 'Four in a row burns the pile' : 'Burn cards clear the pile') + '</div></div>';
  const ranks = '<div class="rl-order">' + order.map(k => '<span class="' + (r.ranks[k].effect ? 'sp' : '') + '">' + k + '</span>').join('') + '</div>';
  showModal('<div class="phead legendHead"><h2>This table</h2><button id="lX" class="x phx" aria-label="Close table rules">×</button></div><p class="legend-std">' + (r.format==='extreme' ? 'Extreme rules.' : r.format==='house' || !std ? 'House Rules.' : 'Classic rules.') + (off.length ? ' ' + esc(off.join('. ')) + '.' : '') + '</p>'
    + store.game.players.slice(1).filter(p => store.game.online && store.game.seats?.[p.id] && !store.game.bots?.includes(p.id))
      .map(p => '<button class="btn gamesOpen" data-report="' + p.id + '">Report or block ' + esc(p.name) + '</button>').join('')
    + steps
    + '<h3>Action cards</h3><div class="rl-grid">' + tiles + '</div>'
    + '<h3>Ordinary cards, low to high</h3>' + ranks
    + '<h3>Pairs</h3><p class="rl-p">Tap a card to lift all its matches. Tap any you want to keep, then tap Play. If you have or draw another match, tap it before the next player plays.</p>'
    + (r.blindFollow ? '<h3>Face-down tries</h3><p class="rl-p">Try a blind match before the next player plays. On a miss, keep only the card you flipped. Your last flip is public and the same rule applies. The next player can take their turn immediately. If they flip and miss, they pick up the pile.</p>' : '')
    + '<label class="row"><span>Move hints<small>What you can play each turn. Your turn always shows</small></span><input type="checkbox" id="lTips"' + (store.settings.tips ? ' checked' : '') + '></label>' + '<label class="row"><span>Card reminders<small>The first time an action card lands, say what it does</small></span><input type="checkbox" id="lHints"' + (store.settings.ruleHints !== false ? ' checked' : '') + '></label>' + '<label class="row"><span>Sound<small>Card sounds and effects</small></span><input type="checkbox" id="lSnd"' + (store.settings.sound ? ' checked' : '') + '></label>' + '<div class="btns"><button class="btn" id="lClose">Close</button><button class="btn primary" id="lSetup">Change rules</button></div>');
  document.querySelectorAll('[data-report]').forEach(b => b.onclick = () => playerSheet(+b.dataset.report));
  $('#lX').onclick = $('#lClose').onclick = hideModal;
  // turn the move hints off or on mid-game, without leaving the table (Matt, 6 Dec)
  $('#lTips').onchange = () => { store.settings.tips = $('#lTips').checked; save(); render(); };
  // the same switches as Setup, so sound and reminders can be turned off without leaving the table (Matt, 12 Dec)
  $('#lHints').onchange = () => { store.settings.ruleHints = $('#lHints').checked; save(); };
  $('#lSnd').onchange = () => { setSound($('#lSnd').checked); save(); };
  // solo: the quick house-rules card on the felt; online the table's rules change by vote, in Setup
  $('#lSetup').onclick = () => { hideModal(); if (store.game && store.game.online) showSetup('rules'); else showWelcome(); };
}

export { hideModal, initDialogs, showLegend, showModal, showOver };
