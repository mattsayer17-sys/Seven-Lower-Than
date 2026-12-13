// Opening choice (Matt, 13 Dec): returning players see two easy picks, Daily Deal or Play a game. How to play stays a link.
import { $ } from './dom.js';
import { hideModal, showModal } from './sheets.js';
import { showSetup } from './setup.js';
import { openDaily } from './dailyshow.js';
import { showPrimer } from './welcome.js';
import { startLearn } from './tour.js';

export function showHome() {
  showModal('<h2>Shiphead</h2><p class="homeSub">Get rid of all your cards. The last one holding cards is the Shiphead.</p>' +
    '<div class="homeBtns"><button class="btn big" id="hLearn">New to Shiphead? Learn in 30 s<small>A short lesson with the computer, then you choose</small></button>' +
    '<button class="btn primary big" id="hDaily">Play today\'s Daily Deal<small>Same cards for everyone. Fewest turns wins</small></button>' +
    '<button class="btn big" id="hPlay">Play a game<small>Against the computer or friends online</small></button></div>' +
    '<p class="homeHow"><button class="lnk" id="hHow">How to play</button></p>');
  $('#hLearn').onclick = () => { hideModal(); startLearn(); };
  $('#hDaily').onclick = () => { hideModal(); openDaily(); };
  $('#hPlay').onclick = () => showSetup('game');
  $('#hHow').onclick = () => { hideModal(); showPrimer(); };
}
