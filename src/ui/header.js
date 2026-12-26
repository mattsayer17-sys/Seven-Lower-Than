import { tableChoices, bindChoices } from './appearance.js';
import { $, esc } from './dom.js';
import { showHome } from './home.js';
import { returnToLobby } from './flow.js';
import { save, store } from './state.js';
import { SFX, setSound, wakeSound } from './audio.js';
import { render } from './render.js';
import { showProfile } from './profile.js';
import { startDemo } from './tour.js';
import { hideModal, showLegend, showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { showPrimer, showWelcome } from './welcome.js';
import { headerDot, openDaily } from './dailyshow.js';
import { openFeedback } from './feedback.js';


export function initHeader() {
$('#msg').onclick = () => {
  if (!store.game || !store.ui.log || !store.ui.log.length) return;
  showModal('<h2>Recent moves</h2>' + store.ui.log.slice().reverse().map(t => '<div class="row"><span>' + esc(t) + '</span></div>').join('') + '<div class="btns"><button class="btn primary" id="lgClose">Close</button></div>');
  $('#lgClose').onclick = hideModal;
};
$('#bProf').onclick = showProfile;
$('#bDaily').onclick = openDaily;
headerDot();
setInterval(headerDot, 60000); // the dot comes back at midnight UTC with the new deal
$('#stats').onclick = showProfile;
$('#capSkip').onclick = () => {
  if (store.demo) {
    store.demo.abort = true;
    if (typeof store.demo.release === 'function') store.demo.release();
  }
};
$('#capNext').onclick = () => {
  if (store.demo?.release) store.demo.release();
};
$('#offNo').onclick = () => $('#offer').classList.add('hidden');
$('#offYes').onclick = () => {
  $('#offer').classList.add('hidden');
  startDemo();
};

// ---------- sheets ----------
$('#bSet').onclick = () => showSettings();
// one tap, any screen: at a table it shows this table's rules; on the home screen it opens How to play (Matt, 12 Dec)
$('#bRules').onclick = () => {
  if (store.game) showLegend();
  else showWelcome({});
};
// Mid online game, New would quietly walk out on the others. Ask first, and say how to get back.
const goHome = () => {
  returnToLobby();
  showHome();
};
$('#bHome').onclick = () => {
  if (store.demo || store.tour) return $('#capSkip').click();
  if (store.remote) return leaveOnline(goHome);
  if (store.game?.meta?.counted) return goHome();
  if (store.game?.phase !== 'play') return goHome();
  showModal('<h2>Return home?</h2><p>This ends the current game.</p><div class="btns"><button class="btn" id="stayGame">Keep playing</button><button class="btn primary" id="goHome">Home</button></div>');
  $('#stayGame').onclick = hideModal;
  $('#goHome').onclick = goHome;
};
$('#bNew').onclick = () => leaveOnline(showSetup);
function leaveOnline(next) {
  const g = store.game;
  if (!(store.remote && g && g.online && g.phase !== 'over')) return next();
  showModal('<h2>Leave this game?</h2><p>Leave for now and come back from Play online, under Your tables. If you are away for 90 seconds on your go, the computer plays it for you.</p><p>Leave for good and the computer takes your seat. You finish last.</p>' +
    '<div class="btns col"><button class="btn primary" id="lvStay">Keep playing</button><button class="btn" id="lvGo">Leave for now</button><button class="btn danger" id="lvQuit">Leave for good</button></div>');
  $('#lvStay').onclick = hideModal;
  $('#lvGo').onclick = () => next();
  $('#lvQuit').onclick = async () => {
    const r = store.remote;
    $('#lvQuit').disabled = true;
    try { if (r) await r.client.t.call({ op: 'leave_game', code: r.code }); } catch (e) { /* the 90s rule covers it */ }
    next();
  };
}
window.addEventListener('resize', () => render());
}


// Settings: one place for the switches a player looks for (Matt, 13 Dec: there was no settings icon)
const sw = (on) => '<i class="sw' + (on ? ' on' : '') + '" aria-hidden="true"></i>';
export function showSettings(home = false) {
  const st = store.settings;
  showModal('<div class="phead"><h2>Settings</h2><button class="x phx" id="setX" aria-label="Close">×</button></div>' +
    '<button class="setrow" role="switch" aria-checked="' + !!st.oneTap + '" id="setTap"><span>One-tap play<small>Tap once to play a single card. Confirm matching cards with Play.</small></span>' + sw(st.oneTap) + '</button>' +
    tableChoices() +
    '<button class="setrow" role="switch" aria-checked="' + !!st.sound + '" id="setSound"><span>Sound</span>' + sw(st.sound) + '</button>' +
    '<button class="setrow" role="switch" aria-checked="' + (st.haptic !== false) + '" id="setHaptics"><span>Haptics<small>Feel taps, burns and the end of a hand</small></span>' + sw(st.haptic !== false) + '</button>' +
    (st.sound ? '<button class="lnk" id="testSound">Test card sound</button>' : '') +
    '<button class="setrow" role="switch" aria-checked="' + (st.ruleHints !== false) + '" id="setHints"><span>Show hints<small>Small cues when an action card first lands</small></span>' + sw(st.ruleHints !== false) + '</button>' +
    '<button class="setrow" role="switch" aria-checked="' + !!st.landscape + '" id="setLand"><span>Sideways table<small>Turn the table to landscape</small></span>' + sw(st.landscape) + '</button>' +
    '<div class="btns col"><button class="btn" id="setHow">How to play</button><button class="btn" id="setFb">Send feedback</button></div>');
  bindChoices();
  const refresh = () => showSettings(home);
  $('#setX').onclick = home ? showHome : hideModal;
  $('#setSound').onclick = () => { setSound(!st.sound); save(); if (st.sound) SFX.play(); refresh(); };
  if ($('#testSound')) $('#testSound').onclick = () => { wakeSound(true); SFX.play(); };
  $('#setTap').onclick = () => { st.oneTap = !st.oneTap; save(); refresh(); };
  $('#setHaptics').onclick = () => {
    st.haptic = st.haptic === false;
    save();
    const toggle = $('#setHaptics');
    toggle.setAttribute('aria-checked', String(st.haptic));
    toggle.querySelector('.sw').classList.toggle('on',st.haptic);
  };
  $('#setHints').onclick = () => { st.ruleHints = st.ruleHints === false; save(); refresh(); };
  $('#setLand').onclick = () => { st.landscape = !st.landscape; document.documentElement.classList.toggle('land', st.landscape); save(); refresh(); };
  $('#setHow').onclick = home ? () => showPrimer(refresh) : () => { hideModal(); showWelcome({}); };
  $('#setFb').onclick = () => openFeedback(showModal, refresh);
}
