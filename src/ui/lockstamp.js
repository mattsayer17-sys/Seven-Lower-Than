import { $, table } from './dom.js';
import { FAST, later, store } from './state.js';
import { fxOn } from './fx.js';
import { SFX, buzz } from './audio.js';

// Original letterpress stamp and sparks. Existing in-game sounds only.
// Pure presentation, never a prerequisite for the next action.
export function lockStamp() {
  const fx = $('#fx');
  if (FAST || !fx || document.hidden) return;
  const stamp = document.createElement('div');
  stamp.className = 'lockStamp';
  const title = document.createElement('strong');
  title.textContent = 'LOCKED IN!';
  stamp.append(title);
  fx.append(stamp);
  const moving = fxOn() && !!stamp.animate;
  const k = store.settings.fast ? .45 : store.settings.motion === 'fast' ? .72 : 1;
  const impact = () => {
    if (!stamp.isConnected || document.hidden) return;
    SFX.lock();
    buzz('lock');
  };
  setTimeout(() => stamp.remove(), moving ? 900*k : 650);
  if (!moving) return impact();

  store.game.players[0].up.forEach((card,i) => {
    const el = table.querySelector('.card[data-id="' + card.id + '"]');
    el?.animate([
      {scale:'1',translate:'0 0'},
      {scale:'1.07',translate:'0 -7px',offset:.32},
      {scale:'.94',translate:'0 2px',filter:'brightness(1.6) sepia(.5)',offset:.52},
      {scale:'1',translate:'0 0'}
    ], {delay:i*100*k,duration:210*k,easing:'ease-out'});
    later(() => {
      if (stamp.isConnected && !document.hidden) SFX.play(false);
    }, (85+i*100)*(store.settings.fast ? 1 : k));
  });
  later(impact, 290*(store.settings.fast ? 1 : k));
  title.animate([
    {transform:'scale(1.6)',opacity:0},
    {transform:'scale(.95)',opacity:1,offset:.14},
    {transform:'scale(1.04)',offset:.25},
    {transform:'scale(1)',opacity:1,offset:.8},
    {transform:'scale(.97)',opacity:0}
  ],{delay:200*k,duration:690*k,fill:'both'});
  for (let i=0;i<24;i++) {
    const angle = Math.PI*i/12;
    const ray = document.createElement('i');
    stamp.append(ray);
    ray.animate([.45,1].map(r => ({
      transform:'translate('+Math.cos(angle)*r*48+'vmin,'+Math.sin(angle)*r*22+'vmin) rotate('+i*15+'deg)',
      opacity:r===1 ? 0 : 1
    })),{delay:290*k,duration:(320+i%4*50)*k,easing:'ease-out',fill:'both'});
  }
}
