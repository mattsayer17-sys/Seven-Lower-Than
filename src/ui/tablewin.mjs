/** Use the existing final-card pause. The caller removes this before showing results. */
export function tableWin(host, colors, motion) {
  const layer = document.createElement('div');
  layer.className = 'tableWin';
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;display:grid;place-items:center;pointer-events:none';
  const banner = document.createElement('strong');
  banner.textContent = 'You win!';
  banner.setAttribute('role','status');
  banner.style.cssText = `position:relative;z-index:1;padding:.18em .55em;border:3px solid;border-radius:1em;background:linear-gradient(#183747,#071829);color:${colors[0]};box-shadow:0 8px 32px #0009,0 0 36px ${colors[1]}66;font:bold clamp(32px,11vmin,64px)/1.15 Georgia,serif`;
  layer.append(banner);
  host.append(layer);
  if (motion === 'off' || !banner.animate) return layer;
  const duration = motion === 'fast' ? 960 : 1500;
  banner.animate([{transform:'scale(.72)'},{transform:'scale(1.1)',offset:.55},{transform:'scale(1)'}],{duration:duration*.32,easing:'ease-out'});
  // Paired bursts from the rails, independent of the deck RNG.
  for (let i=0; i<56; i++) {
    const piece = document.createElement('i');
    const side = i%2 ? -1 : 1;
    const x = side*(9 + (i*17)%54), y = 14 + (i*23)%45;
    piece.setAttribute('aria-hidden','true');
    piece.style.cssText = `position:absolute;top:58%;${side>0?'left':'right'}:0;width:7px;height:14px;border-radius:2px;background:${colors[i%colors.length]}`;
    layer.append(piece);
    piece.animate([
      {transform:'translate(0,0) rotate(0)',opacity:1,easing:'ease-out'},
      {transform:`translate(${x*.65}vw,-${y}vh) rotate(265deg)`,offset:.44,opacity:1,easing:'ease-in'},
      {transform:`translate(${x}vw,42vh) rotate(730deg)`,opacity:0}
    ],{duration:duration*.80,delay:i%7*duration*.032,fill:'both'});
  }
  return layer;
}
