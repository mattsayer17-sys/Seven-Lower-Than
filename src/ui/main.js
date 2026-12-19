import { displayCard } from './cards.js';
import Shed from '../engine.js';
import { FAST, applyFelt, store } from './state.js';
import { showSetup } from './setup.js';
import { showHome } from './home.js';
import { showOnline, syncRecordOwnership } from './online.js';
import { render } from './render.js';
import { advance, newGame } from './flow.js';
import { initInput } from './input.js';
import { wakeSound } from './audio.js';
import { loadProfiles, prof, toastTest, updateStats } from './profile.js';
import { applyMotion, fxTest, pickFx } from './fx.js';
import { startDemo } from './tour.js';
import { maybeWelcome, showWelcome } from './welcome.js';
import { chatIncoming, chatSync, initChat, reactTo } from './chat.js';
import { initHeader } from './header.js';
import { initAccess, hooks } from './access.js';
import { humanTap } from './input.js';
import { initDialogs } from './sheets.js';
import { tableForTest } from './vote.js';
import Online from '../online.js';
import { initNative, onPushOpen } from './native.js';
import { initAds } from './ads.js';
import { finishSocialReturn, resumeBackup, secondOpen, offerBackup } from './saveprogress.js';
import { dayKey as currentDeal } from './daily.js';
import { maybeDailyPrompt, retryDaily, headerDot as refreshDot } from './dailyshow.js';
import { trackOpen } from './feedback.js';
import { initShowcase } from './showcase.js';



applyMotion();
initInput();
hooks.tap = humanTap;
initAccess();
initDialogs();
loadProfiles();
initChat();
initHeader();
window.Shed = Shed; // handy in the console, and used by the test driver
window.__ms = {
  displayCard,
  demo: () => startDemo(),
  pickFx: (i, n) => pickFx(i, n),
  fx: fxTest,
  toast: id => toastTest(id),
  chatOnline: () => {
    if (store.game) {
      store.game.meta.online = true;
      chatSync();
    }
  },
  chatIncoming: (n, t) => chatIncoming(n, t),
  react: ev => reactTo(ev),
  game: () => store.game,
  ui: () => store.ui,
  layout: () => store.lastL,
  tour: () => store.tour,
  prof: () => prof(),
  advance: () => advance(),
  render: () => render(),
  setSettings: o => Object.assign(store.settings, o),
  settings: () => store.settings,
  table: tableForTest,
  welcome: () => showWelcome(),
  digest: () => Online.digest(store.game),
  remote: () => store.remote
};
updateStats();
applyFelt();
const params = new URLSearchParams(location.search);
const offerOnOpen = !FAST && !location.search && secondOpen();
newGame({ lobby: !FAST && !params.has('show') });
initShowcase();
// Every visit starts on the setup sheet with the last choices ticked. First-timers get the welcome instead.
// An invite link (?join=CODE) goes straight to that table instead.
{
  const p = prof();
  let join = '';
  try {
    join = new URLSearchParams(location.search).get('join') || '';
    if (join) history.replaceState(null, '', location.pathname + location.hash);
  } catch (e) {}
  if (join) {
    if (p) p.flags.welcomed = true;
    showOnline({ join });
  } else if (p && (p.flags.welcomed || p.flags.offer || p.g > 0) && (!FAST || window.__MS_START)) {
    if (window.__MS_START) showSetup('game');
    else {
      showHome();
      if (offerOnOpen) setTimeout(() => {
        if (!store.remote && store.game?.meta?.lobby && document.querySelector('#modal:not(.hidden) #hQuick')) offerBackup(showHome);
      }, 4100);
    }
  }
  else if (!FAST && !params.has('show')) maybeWelcome();
}
// the iPhone app: invite links and notification taps open the table
function openPlayLink(mode) {
  // A link must never abandon a match, a friend's lobby or an active lesson.
  if (store.demo || store.remote || !store.game?.meta?.lobby || !document.querySelector('#modal:not(.hidden) #hQuick')) return;
  document.getElementById('boot')?.remove();
  if (mode === 'learn') startDemo();
}
if (!params.has('join') && ['learn','home'].includes(params.get('play'))) openPlayLink(params.get('play'));
const authReturn = url => finishSocialReturn(url, showHome);
initNative({ onPlay: openPlayLink, onResume: () => wakeSound(true), onJoin: join => {
  document.getElementById('boot')?.remove();
  showOnline({ join });
}, onAuth: url => {
  document.getElementById('boot')?.remove();
  return authReturn(url);
} });
if (params.has('code') || params.has('error')) {
  const href = location.href;
  history.replaceState(null, '', location.pathname);
  authReturn(href);
} else resumeBackup();
retryDaily();
window.addEventListener('online', () => { resumeBackup(); retryDaily(); });
function refreshDate() {
  const home = document.querySelector('#modal:not(.hidden) .club');
  if (home && home.dataset.day !== currentDeal()) {
    refreshDot();
    showHome();
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { refreshDate(); resumeBackup(); retryDaily(); }
});
setInterval(refreshDate, 30000);
initAds();
trackOpen();
syncRecordOwnership().catch(() => {});
onPushOpen(join => showOnline({ join }));
// once the first deal has settled, say hello (once per profile)
const welcomeTimer = setInterval(() => { maybeWelcome(); const p = prof(); if (p && p.flags.knowAsked === true) clearInterval(welcomeTimer); }, 500);
// the Daily is offered once a day on first open, after any welcome card (it never stacks on one)
let dailyTries = 0;
const dailyTimer = setInterval(() => { if (maybeDailyPrompt() || ++dailyTries > 60) clearInterval(dailyTimer); }, 800);

// Give each title a readable hold after the deal animation. Invites, shortcuts and reduced motion go directly to play.
{
  const boot = document.getElementById('boot');
  if (boot) {
    if (FAST || params.has('code') || params.has('error') || params.has('join') || params.has('play') || params.has('show') ||
        store.settings.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      boot.remove();
    } else {
      boot.style.setProperty('--backimg', getComputedStyle(document.getElementById('table')).getPropertyValue('--backimg'));
      boot.querySelector('.bt').append(document.querySelector('.brand .word').cloneNode(true));
      const fan = boot.querySelector('.titleFan');
      for (const [i, card] of [[], ['2','S'], ['7','H'], ['10','C'], []].entries()) {
        const item = document.createElement('i');
        item.style.setProperty('--tilt', (i-2)*15+'deg');
        item.style.setProperty('--beat', i*48+'ms');
        item.innerHTML = displayCard(...card);
        fan.append(item);
      }
      const hide = () => {
        if (boot.classList.contains('gone')) return;
        boot.classList.add('gone');
        setTimeout(() => boot.remove(), 240);
      };
      boot.addEventListener('pointerdown', hide, {once:true});
      // The final 240 ms of the Shiphead slot fade to the ready menu.
      setTimeout(hide, 6760);
    }
  }
}
