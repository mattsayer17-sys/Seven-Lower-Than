import { $ } from './dom.js';
import { hideModal, showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { openDaily } from './dailyshow.js';
import { showPrimer } from './welcome.js';
import { startLearn } from './tour.js';

import { displayCard } from './cards.js';
import { prof } from './profile.js';
import { dailyTried, dayKey } from './daily.js';

export function showHome() {
  const returning = prof().g > 0;
  const daily = dailyTried(dayKey()) ? 'View today’s deal or practise' : 'Same cards for everyone. Fewest turns wins';
  const fan = [[], ['A','S'], ['Q','H'], ['K','S'], []].map((card,i) =>
    `<i style="--tilt:${(i-2)*14}deg">${displayCard(...card)}</i>`).join('');
  const choice = (id,title,detail) => `<button class="btn big${id === (returning ? 'hPlay' : 'hLearn') ? ' primary' : ''}" id="${id}">${title}<small>${detail}</small></button>`;
  showModal(`<div class="club">
    <h2 aria-label="Shiphead">${$('.brand .word').outerHTML}</h2>
    <p>Be first to play all your cards</p>
    <div class="spread" aria-hidden="true">${fan}</div>
    <div class="homeBtns">
      ${choice('hLearn','Learn by playing','Watch the moves, then try a hand')}
      ${choice('hDaily','Daily Deal',daily)}
      ${choice('hPlay','Play a game','Computer, friends online or house rules')}
    </div>
    <button class="lnk" id="hHow">How to play</button>
  </div>`);
  $('.club').style.setProperty('--backimg', getComputedStyle($('#table')).getPropertyValue('--backimg'));
  $('#hLearn').onclick = () => { hideModal(); startLearn(); };
  $('#hDaily').onclick = () => openDaily(showHome);
  $('#hPlay').onclick = () => showSetup('game',showHome);
  $('#hHow').onclick = () => showPrimer(showHome);
}
