import { showSettings } from './header.js';
import { cup } from './cup.mjs';
import { crewPreview } from './crews.js';

import { $, esc } from './dom.js';
import { showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { openDaily } from './dailyshow.js';
import { showPrimer } from './welcome.js';



import { displayCard } from './cards.js';
import { prof, scoreName, showProfile } from './profile.js';
import { savedDaily, dailyStreak, dailyTried, dayKey } from './daily.js';
import { newGame } from './flow.js';
import { save, store } from './state.js';
import { showOnline, homeInvites } from './online.js';

function dailyDetail(p) {
  const today = dayKey(), result = p.daily[today], streak = dailyStreak(p);
  const run = streak > 0 ? ' · ' + streak + '-day streak' : '';
  if (result) return (result.res === 'win' ? 'Won in ' + Number(result.turns) + ' turns' : 'See leaderboard') + (run || ' · Practise again');
  if (savedDaily(today)) return 'Resume where you left off' + run;
  if (dailyTried(today)) return 'Practise again';
  return streak > 1 ? 'New deal' + run : 'Fewest turns wins';
}

export function showHome() {
  const p = prof();
  const opponents = Math.max(2, Math.min(5, store.settings.players | 0)) - 1;
  const format = ({classic:'Standard',house:'House rules',extreme:'Extreme'})[store.settings.format] || 'Standard';
  const solo = format + ' · ' + (opponents === 1 ? '1 computer opponent' : opponents + ' computer opponents');
  const fan = [[],[],[],['Q','H'],['10','D'],['2','S'],['J','S'],['K','H'],['A','D']].map((card,i) =>
    `<i style="--col:${i%3-1};--tilt:${i<6?0:(i-7)*13}deg">${displayCard(...card)}</i>`).join('');
  const choice = (id,title,detail) => `<button class="btn big${id === 'hQuick' ? ' primary' : ''}" id="${id}">${title}<small>${detail}</small></button>`;
  showModal(`<div class="club">
    <div class="homeDeck">
    <h2 aria-label="Shiphead">${$('.brand .word').outerHTML}</h2>
    <button id="hProfile" class="accountBar" aria-label="My account, ${esc(scoreName())}">
      <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 5 0 0 1 16 0v2"/></svg>
      <span>${esc(scoreName())}</span>
    </button>
    <div class="spread formation" aria-hidden="true">${fan}</div>
    </div>
    <div class="homeBtns">
      <div id="friendBox" aria-live="polite"></div>
      <div id="friendNote" class="note" role="status"></div>
      ${choice('hQuick','Play now',solo)}
      ${choice('hDaily','Daily Deal',dailyDetail(p))}
      ${choice('hOnline','Play friends','Invite a friend or join a table')}
    </div>
    <div class="homeHelp"><button class="lnk" id="hSettings">Settings</button><button class="lnk" id="hPlay">Game setup</button><button class="lnk" id="hHow">How to play</button></div>
  </div>`);
  $('.club').dataset.day = dayKey();
  $('.club').style.setProperty('--backimg', getComputedStyle($('#table')).getPropertyValue('--backimg'));
  $('#hQuick').onclick = quickGame;
  $('#hOnline').onclick = () => showOnline({back:showHome});
  homeInvites();
  const home = $('.club');
  crewPreview().then(info => {
    if (!home.isConnected || !info) return;
    if (info.daily) $('#hDaily small').textContent = info.daily;
  }).catch(()=>{});
  $('#hDaily').onclick = () => openDaily(showHome);
  $('#hSettings').onclick = () => showSettings(true);
  $('#hPlay').onclick = () => showSetup('game',showHome);
  $('#hProfile').onclick = showProfile;
  $('#hHow').onclick = () => showPrimer(showHome);
}

function quickGame() {
  const settings = store.settings;
  let count = Math.min(4, Math.max(1, settings.players - 1));
  let level = settings.cpu[0];
  let format = settings.format;
  const tips = {
    easy: 'Makes one swap at most and takes more chances.',
    normal: 'Plans swaps and plays cautiously on big piles.',
    hard: 'Plans extra turns and blocks your face-up cards.'
  };
  const choices = (id, title, values, selected) =>
    `<h3 id="${id}Title">${title}</h3><div id="${id}" class="seg" role="group" aria-labelledby="${id}Title">` +
    values.map(([value, label]) => `<button data-value="${value}" aria-pressed="${selected === value}" class="${selected === value ? 'on' : ''}">${label}</button>`).join('') + '</div>';
  showModal(`<div class="quickGame">
    <h2>Quick game</h2>
    <details class="fold"><summary>Solo Cup · ${cup(prof(),dayKey()).detail}</summary>
    <p class="note">Any difficulty. For skip challenges, use Standard or Extreme if your House Rules disable skips. Finish a game, complete the day's challenge, then win a game. Earn 5, 5 and 20 XP. Losses keep your progress. New cup at midnight UTC.</p></details>
    ${choices('qFormat','Rules', [['classic','Standard'],['house','House'],['extreme','Extreme']], format)}
    <small id="qHouse" class="${format === 'house' ? '' : 'hidden'}">Uses your saved House Rules.</small>
    ${choices('qCount','Computer opponents', [1,2,3,4].map(n => [n,n]), count)}
    ${choices('qLevel','Difficulty', [['easy','Easy'],['normal','Medium'],['hard','Hard']], level)}
    <p id="qTip" aria-live="polite">${tips[level]}</p>
    <div class="btns"><button class="btn" id="qBack">Back</button><button class="btn primary" id="qDeal">Deal</button></div>
  </div>`);
  document.querySelectorAll('.quickGame .seg button').forEach(button => {
    button.onclick = () => {
      const group = button.parentElement;
      if (group.id === 'qFormat') {
        format = button.dataset.value;
        $('#qHouse').classList.toggle('hidden', format !== 'house');
      } else if (group.id === 'qCount') count = Number(button.dataset.value);
      else {
        level = button.dataset.value;
        $('#qTip').textContent = tips[level];
      }
      for (const other of group.children) {
        other.classList.toggle('on', other === button);
        other.setAttribute('aria-pressed', String(other === button));
      }
    };
  });
  $('#qBack').onclick = showHome;
  $('#qDeal').onclick = () => {
    settings.format = format;
    settings.players = count + 1;
    settings.cpu.fill(level, 0, count);
    save();
    newGame();
  };
}
