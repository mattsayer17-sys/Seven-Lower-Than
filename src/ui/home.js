import { $, esc } from './dom.js';
import { hideModal, showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { openDaily } from './dailyshow.js';
import { showPrimer } from './welcome.js';
import { startLearn } from './tour.js';

import { displayCard } from './cards.js';
import { keyName, prof } from './profile.js';
import { dailyStreak, dailyTried, dayKey } from './daily.js';
import { newGame } from './flow.js';
import { store } from './state.js';
import { showOnline } from './online.js';

function dailyDetail(p) {
  const today = dayKey(), result = p.daily[today], streak = dailyStreak(p);
  const run = streak > 1 ? ' · ' + streak + ' day streak' : '';
  if (result) return (result.res === 'win' ? 'Won in ' + Number(result.turns) + ' turns' : 'See your result') + (run || ' · Practise again');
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
  const fan = [[], ['A','S'], ['Q','H'], ['K','S'], []].map((card,i) =>
    `<i style="--tilt:${(i-2)*14}deg">${displayCard(...card)}</i>`).join('');
  const choice = (id,title,detail) => `<button class="btn big${id === (ready ? 'hQuick' : 'hLearn') ? ' primary' : ''}" id="${id}">${title}<small>${detail}</small></button>`;
  showModal(`<div class="club">
    <div class="homeDeck">
    <h2 aria-label="Shiphead">${$('.brand .word').outerHTML}</h2>
    <p>Be first to play all your cards</p>
    <div class="spread" aria-hidden="true">${fan}</div>
    </div>
    <div class="homeBtns">
      ${ready ? choice('hQuick','Quick play',solo) : choice('hLearn','Learn by playing','Swap cards and play a guided hand')}
      ${choice('hOnline','Play online','Invite friends or join a table')}
      ${choice('hDaily','Daily Deal',dailyDetail(p))}
      ${ready ? choice('hPlay','Game setup','Players, difficulty and house rules') : choice('hPlay','Play a game','Computer opponents and house rules')}
    </div>
    ${ready ? '<div class="homeHelp"><button class="lnk" id="hLearn">Guided hand</button><button class="lnk" id="hHow">How to play</button></div>' : '<button class="lnk" id="hHow">How to play</button>'}
  </div>`);
  $('.club').style.setProperty('--backimg', getComputedStyle($('#table')).getPropertyValue('--backimg'));
  $('#hLearn').onclick = () => { hideModal(); startLearn(); };
  if (ready) $('#hQuick').onclick = () => newGame();
  $('#hOnline').onclick = () => showOnline({back:showHome});
  $('#hDaily').onclick = () => openDaily(showHome);
  $('#hPlay').onclick = () => showSetup('game',showHome);
  $('#hHow').onclick = () => showPrimer(showHome);
}
