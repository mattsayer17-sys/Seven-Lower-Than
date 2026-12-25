// A static fan remains on the felt until the player leaves the result.
export function tableWin(host, colors, motion, result) {
  const win = result === 'win';
  const layer = document.createElement('div');
  layer.className = 'tableWin';
  layer.setAttribute('aria-hidden','true');
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none';
  host.append(layer);
  const moving = motion !== 'off' && layer.animate;
  const duration = motion === 'fast' ? 1150 : win ? 2800 : 1750;
  const suits = ['♠','♥','♣','♦'];
  const count = win ? 9 : 5;
  for (let i = 0; i < count; i++) {
    const angle = (i - (count-1)/2) * (win ? 12 : 15);
    const card = document.createElement('b');
    const suit = suits[i%4];
    card.textContent = (win ? ['6','7','8','9','10','J','Q','K','A'][i] : ['6','7','8','9','10'][i]) + suit;
    card.style.cssText = `position:absolute;top:12%;left:50%;width:16vmin;height:23vmin;transform-origin:50% 145%;transform:translateX(-50%) rotate(${angle}deg);border-radius:1.7vmin;background:linear-gradient(#fff,#ffefd1);box-shadow:0 .4vmin 1.6vmin #0007;color:${i%2?'#b52141':'#10263b'};font:bold 3.5vmin Georgia;padding:1vmin;text-align:left`;
    const pip = document.createElement('span');
    pip.style.cssText = 'display:block;text-align:center;font-size:10vmin';
    pip.textContent = suit;
    card.append(pip);
    layer.append(card);
    if (moving) card.animate([{ transform:'translate(-50%,55%) scale(.3)',opacity:0 },{}],
      {duration:duration*.24,delay:i*duration*.026,easing:'ease-out',fill:'backwards'});
  }
  if (!moving) return layer;
  if (win) {
    // Two streams tumble out of the fan and bounce across the rails.
    for (let i=0; i<26; i++) {
      const card = layer.children[i%count].cloneNode(true);
      const d = i%2 ? -1 : 1;
      const pose = (x,y,r) => ({transform:`translate(calc(-50% + ${d*x}vw),${y}vh) rotate(${d*r}deg) scale(.78)`});
      layer.append(card);
      card.animate([
        {...pose(0,4,0),opacity:0},
        {...pose(18,-7,32),opacity:1,easing:'ease-in'},
        {...pose(37,30,107),opacity:1,easing:'ease-out'},
        {...pose(48,9,165),opacity:1,easing:'ease-in'},
        {...pose(68,50,236),opacity:0}
      ],{duration:duration*.49,delay:duration*(.13+Math.floor(i/2)*.034),fill:'both'});
    }
  }
  // Paired bursts from the rails, independent of the deck RNG.
  for (let i=0; i<(win ? 56 : 24); i++) {
    const piece = document.createElement('i');
    const side = i%2 ? -1 : 1;
    const x = side*(9 + (i*17)%54), y = 14 + (i*23)%45;
    piece.setAttribute('aria-hidden','true');
    piece.style.cssText = `position:absolute;top:46%;${side>0?'left':'right'}:0;width:7px;height:14px;border-radius:2px;background:${colors[i%colors.length]}`;
    layer.append(piece);
    piece.animate([
      {transform:'translate(0,0) rotate(0)',opacity:1,easing:'ease-out'},
      {transform:`translate(${x*.65}vw,-${y}vh) rotate(265deg)`,offset:.44,opacity:1,easing:'ease-in'},
      {transform:`translate(${x}vw,42vh) rotate(730deg)`,opacity:0}
    ],{duration:duration*.80,delay:i%7*duration*.032,fill:'both'});
  }
  return layer;
}
