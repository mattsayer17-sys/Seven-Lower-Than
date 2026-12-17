import { $, esc } from './dom.js';
import { hideModal, showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { openDaily } from './dailyshow.js';
import { showPrimer } from './welcome.js';
import { startLearn } from './tour.js';

import { isSaved, showSaveFlow } from './saveprogress.js';
import { displayCard } from './cards.js';
import { keyName, prof, showProfile, showGames } from './profile.js';
import { dailyStreak, dailyTried, dayKey } from './daily.js';
import { newGame } from './flow.js';
import { save, store } from './state.js';
import { showOnline } from './online.js';

function dailyDetail(p) {
  const today = dayKey(), result = p.daily[today], streak = dailyStreak(p);
  const run = streak > 0 ? ' · ' + streak + '-day streak' : '';
  if (result) return (result.res === 'win' ? 'Won in ' + Number(result.turns) + ' turns' : 'See leaderboard') + (run || ' · Practise again');
  if (dailyTried(today)) return 'First try used · Practise today’s deal';
  return streak > 1 ? 'New deal' + run : 'Same cards for everyone. Fewest turns wins';
}

export function showHome() {
  const p = prof(), ready = p.g > 0 || !!p.ach.tour;
  const opponents = Math.max(2, Math.min(5, store.settings.players | 0)) - 1;
  const key = 'cpu-' + (store.settings.cpu[0] || 'normal');
  const score = p.h2h[key];
  const solo = opponents > 1 ? 'You against ' + opponents + ' computer players' :
    score ? 'You ' + Number(score.w) + ' – ' + Number(score.l) + ' ' + esc(keyName(key)) : 'You against the computer · ' + esc(keyName(key).slice(4));
  const fan = [[],[],[],['Q','H'],['10','D'],['2','S'],['J','S'],['K','H'],['A','D']].map((card,i) =>
    `<i style="--col:${i%3-1};--tilt:${i<6?0:(i-7)*13}deg">${displayCard(...card)}</i>`).join('');
  const choice = (id,title,detail) => `<button class="btn big${id === (ready ? 'hQuick' : 'hLearn') ? ' primary' : ''}" id="${id}">${title}<small>${detail}</small></button>`;
  showModal(`<div class="club">
    <div class="homeDeck">
    <h2 aria-label="Shiphead">${$('.brand .word').outerHTML}</h2>
    <div class="accountBar">
      <button id="hProfile">My account</button>
      ${isSaved() ? '<button id="hHistory">Game history</button>' :
        '<button id="hSignIn">Sign in</button><button id="hSignUp">Sign up</button>'}
    </div>
    <div class="spread formation" aria-hidden="true">${fan}</div>
    </div>
    <div class="homeBtns">
      ${ready ? choice('hQuick','Quick play',solo) : choice('hLearn','Learn by playing','Swap cards and play a guided hand')}
      ${choice('hOnline','Play online','Invite friends or join a table')}
      ${choice('hDaily','Daily Deal',dailyDetail(p))}
      ${ready ? choice('hPlay','Game setup','Players, difficulty and house rules') : choice('hPlay','Play a game','Computer opponents and house rules')}
    </div>
    <div class="homeHelp">${ready ? '<button class="lnk" id="hLearn">Guided hand</button>' : ''}<button class="lnk" id="hHow">How to play</button><button class="lnk" id="hRecord">My record</button></div>
  </div>`);
  $('.club').dataset.day = dayKey();
  $('.club').style.setProperty('--backimg', getComputedStyle($('#table')).getPropertyValue('--backimg'));
  $('#hLearn').onclick = () => { hideModal(); startLearn(); };
  if (ready) $('#hQuick').onclick = quickGame;
  $('#hOnline').onclick = () => showOnline({back:showHome});
  $('#hDaily').onclick = () => openDaily(showHome);
  $('#hPlay').onclick = () => showSetup('game',showHome);
  $('#hProfile').onclick = showProfile;
  $('#hRecord').onclick = showProfile;
  if ($('#hHistory')) $('#hHistory').onclick = () => showGames(showHome);
  if ($('#hSignIn')) $('#hSignIn').onclick = () => showSaveFlow('signin', showHome);
  if ($('#hSignUp')) $('#hSignUp').onclick = () => showSaveFlow('save', showHome);
  $('#hHow').onclick = () => showPrimer(showHome);
}

function quickGame() {
  const settings = store.settings;
  let count = Math.min(4, Math.max(1, settings.players - 1));
  let level = settings.cpu[0];
  const choices = (id, title, values, selected) =>
    `<h3 id="${id}Title">${title}</h3><div id="${id}" class="seg" role="group" aria-labelledby="${id}Title">` +
    values.map(([value, label]) => `<button data-value="${value}" class="${selected === value ? 'on' : ''}">${label}</button>`).join('') + '</div>';
  showModal(`<div class="quickGame">
    <h2>Quick play</h2>
    ${choices('qCount','Computer opponents', [1,2,3,4].map(n => [n,n]), count)}
    ${choices('qLevel','Difficulty', [['easy','Easy'],['normal','Medium'],['hard','Hard']], level)}
    <div class="btns"><button class="btn" id="qBack">Back</button><button class="btn primary" id="qDeal">Deal</button></div>
  </div>`);
  document.querySelectorAll('.quickGame .seg button').forEach(button => {
    button.onclick = () => {
      const group = button.parentElement;
      if (group.id === 'qCount') count = Number(button.dataset.value);
      else level = button.dataset.value;
      for (const other of group.children) {
        other.classList.toggle('on', other === button);
        other.setAttribute('aria-pressed', String(other === button));
      }
    };
  });
  $('#qBack').onclick = showHome;
  $('#qDeal').onclick = () => {
    settings.players = count + 1;
    settings.cpu.fill(level, 0, count);
    save();
    newGame();
  };
}
