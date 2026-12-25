export const BACKS = {
  shiphead: ['#13224a', '#13224a'],
  red: ['#90233a', '#400e20'],
  blue: ['#165974', '#08243c'],
  midnight: ['#2a2b34', '#090b11']
};

// the house back (brand, 6 Dec): navy, fine brass lattice, double brass frame, the two-tone SH monogram
export function houseMark(ink = '#e3c58e', light = '#f3ecdc') {
  return `<g transform='translate(29.58 81.50) scale(0.3161)'><path fill='${ink}' d='M32.37 0.98Q23.24 0.98 16.46-1.78Q9.67-4.54 5.88-10.13Q2.10-15.72 2-24.22L18.80-24.22Q19.04-20.75 20.73-18.38Q22.41-16.02 25.32-14.79Q28.22-13.57 32.13-13.57Q35.69-13.57 38.21-14.55Q40.72-15.53 42.09-17.24Q43.46-18.95 43.46-21.19Q43.46-23.24 42.19-24.68Q40.92-26.12 38.35-27.22Q35.79-28.32 31.79-29.20L24.12-30.96Q14.75-33.11 9.33-37.96Q3.91-42.82 3.91-51.17Q3.91-57.91 7.57-62.99Q11.23-68.07 17.65-70.90Q24.07-73.73 32.37-73.73Q40.82-73.73 47.07-70.87Q53.32-68.02 56.74-62.87Q60.16-57.71 60.25-50.93L43.36-50.93Q43.07-54.83 40.26-57.01Q37.45-59.18 32.32-59.18Q28.91-59.18 26.64-58.30Q24.37-57.42 23.22-55.86Q22.07-54.30 22.07-52.34Q22.07-50.20 23.34-48.68Q24.61-47.17 27.03-46.14Q29.44-45.12 32.71-44.38L38.92-42.97Q44.29-41.80 48.44-39.84Q52.59-37.89 55.44-35.21Q58.30-32.52 59.77-29Q61.23-25.49 61.23-21.14Q61.23-14.21 57.79-9.25Q54.35-4.30 47.90-1.66Q41.46 0.98 32.37 0.98'/><path fill='${light}' d='M78.86 0L61.33 0L61.33-72.75L78.86-72.75L78.86-43.55L107.57-43.55L107.57-72.75L125.10-72.75L125.10 0L107.57 0L107.57-29.25L78.86-29.25'/></g>`;
}

const SHIP_BACK = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 140'><defs><pattern id='d' width='5' height='5' patternUnits='userSpaceOnUse' patternTransform='rotate(45)'><path d='M0 0H5M0 0V5' stroke='#e3c58e' stroke-width='.35' opacity='.14'/></pattern><radialGradient id='r' cx='50%' cy='45%' r='65%'><stop offset='0' stop-color='#1a2d63'/><stop offset='1' stop-color='#13224a'/></radialGradient></defs><rect width='100' height='140' rx='9' fill='#fff'/><rect x='5' y='5' width='90' height='130' rx='6' fill='url(#r)'/><rect x='5' y='5' width='90' height='130' rx='6' fill='url(#d)'/><rect x='9.5' y='9.5' width='81' height='121' rx='3.5' fill='none' stroke='#c9a56a' stroke-width='1.1'/><rect x='12' y='12' width='76' height='116' rx='2.2' fill='none' stroke='#c9a56a' stroke-width='.4' opacity='.7'/><g fill='none' stroke='#d6b57a'><ellipse cx='50' cy='70' rx='32' ry='40' stroke-width='1.2'/><ellipse cx='50' cy='70' rx='29.5' ry='37.5' stroke-width='.65' stroke-dasharray='1.3 2'/><path d='M16 35V16H35Q21 21 16 35ZM84 35V16H65Q79 21 84 35ZM16 105V124H35Q21 119 16 105ZM84 105V124H65Q79 119 84 105Z'/></g><path fill='#e4c58e' d='M50 16L55 22L50 28L45 22ZM50 112L55 118L50 124L45 118ZM50 37L54 45L50 50L46 45ZM50 90L54 95L50 103L46 95Z'/>${houseMark()}</svg>`;
// All detail is rotationally symmetric, so a face-down card gives no orientation cue.
const editions = {
  red:['#ffdbac','#bc7853','claret'],
  blue:['#def3ff','#88b4cc','atlantic'],
  midnight:['#f6dd9a','#ad8846','midnight']
};
// Original Shiphead vector illustrations. Repeat the scene at both ends of the card.
function vignette(pin, edge, ink, trim) {
  const rays = (count,step,shape) => Array.from({length:count},(_,i)=>
    `<path transform="rotate(${(i-(count-1)/2)*step} 50 53)" d="${shape}"/>`).join('');
  const star = 'M50 11L52 18L57 20L52 22L50 29L48 22L43 20L48 18Z';
  switch(pin) {
    case 'claret':
      return `<g fill="${trim}">${rays(9,12,'M50 54L47 16L50 12L53 16Z')}</g>
        <path fill="${edge}" stroke="${ink}" stroke-width="2" d="M50 16L74 40L50 64L26 40Z"/>
        <path fill="${ink}" d="M50 22L67 40H33L50 58ZM50 40H67L50 58Z"/>`;
    case 'atlantic':
      return `<circle cx="50" cy="37" r="23" fill="${trim}" opacity=".42"/>
        <path d="M49 13H68L60 17L68 21H49ZM47 18V44H24Q39 35 47 18ZM51 23Q65 29 72 44H51Q56 35 51 23Z"/>
        <path fill="${trim}" d="M18 46H82L70 54Q50 48 30 54Z"/>
        <path stroke="${ink}" stroke-width="2" fill="none" d="M12 54Q22 60 34 55T56 55T78 55L88 53"/>`;
    case 'midnight':
      return `<circle cx="50" cy="70" r="34" stroke="${trim}" stroke-dasharray="2 3" stroke-width="5" fill="none"/>
        <path d="M13 26L43 43L50 10L57 43L87 26L73 59H27Z"/>
        <path fill="${trim}" d="M50 10V53L57 43ZM13 26L33 54L40 49ZM87 26L60 50L57 43Z"/>`;
    case 'tide':
      return `<path fill="${trim}" d="M10 54C31 52 29 13 57 14Q80 13 81 35C66 21 53 41 88 47L88 60H10Z"/>
        <path d="M11 48C32 43 27 13 55 12Q82 10 83 35L74 28L74 36Q62 20 56 39Q52 46 66 49C40 50 54 19 68 23C37 17 43 52 11 48Z"/>
        <path fill="${edge}" d="M10 56Q35 56 46 36Q43 58 85 53Q74 56 89 61H10Z"/>`;
    case 'ruby':
      return `<g fill="${trim}">${rays(13,12,'M50 51L47 9H53Z')}</g>
        <circle cx="50" cy="48" r="21" stroke="${edge}" stroke-width="3"/>
        <path fill="${edge}" d="M10 50L23 36L37 49L46 42L56 51L76 31L90 45V70H10Z"/>
        <path fill="${trim}" d="M10 50L23 36L20 47L37 49ZM56 51L76 31L73 41L84 46Z"/>`;
    case 'eclipse':
      return `<circle cx="50" cy="35" r="22" fill="${trim}"/><circle cx="50" cy="35" r="19"/>
        <circle cx="54" cy="32" r="17" fill="${edge}"/>
        <ellipse cx="50" cy="35" rx="39" ry="9" transform="rotate(-23 50 35)" fill="none" stroke="${ink}" stroke-width="2"/>
        <circle cx="78" cy="17" r="4"/>`;
    case 'royal':
      return `<path d="M50 14C38 25 21 30 24 43Q29 55 46 46L42 55H58L54 46Q71 55 76 43C79 30 62 25 50 14Z"/>
        <path fill="${edge}" d="M38 33L45 37L50 27L55 37L62 33L59 43H41Z"/>
        <path fill="${trim}" d="M13 15L33 19L17 29L22 23ZM87 15L67 19L83 29L78 23Z"/>`;
    case 'moon':
      return `<path d="M59 15A18 18 0 1 0 68 39A15 15 0 0 1 59 15Z"/>
        <path fill="${trim}" d="M11 48L23 32L40 48L53 50L77 31L89 48ZM11 51H89L76 54H20Z"/>
        <path transform="translate(47 8) scale(.5)" d="${star}"/>`;
    case 'captain':
      return `<g fill="${trim}" stroke="${edge}" stroke-width="1.4">${rays(9,15,'M50 52Q33 12 50 12Q67 12 50 52Z')}</g>
        <circle cx="50" cy="39" r="13" fill="${edge}" stroke="${ink}" stroke-width="2"/>
        <circle cx="46" cy="35" r="4"/><path d="M14 42Q50 66 86 42Q50 76 14 42Z"/>`;
    default: return '';
  }
}

export function engravedBack(bg, edge, ink, trim, pin) {
  const scene = vignette(pin,edge,ink,trim);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
    <defs><radialGradient id="shade"><stop stop-color="${bg}"/><stop offset="1" stop-color="${edge}"/></radialGradient></defs>
    <rect width="100" height="140" rx="9" fill="#f5efdf"/>
    <rect x="4" y="4" width="92" height="132" rx="6" fill="url(#shade)"/>
    <g fill="${ink}">${scene}<g transform="rotate(180 50 70)">${scene}</g></g>
    <rect x="8" y="8" width="84" height="124" rx="4" fill="none" stroke="${trim}" stroke-width="1.5"/>
    <path fill="${edge}" stroke="${ink}" stroke-width="1.5" d="M10 70L28 53H72L90 70L72 87H28Z"/>
    <path fill="${trim}" d="M14 70L21 66L25 70L21 74ZM86 70L79 66L75 70L79 74Z"/>
    ${houseMark(ink,'#fff8e7')}</svg>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

export function backURI(k) {
  return Object.hasOwn(editions,k) ? engravedBack(...BACKS[k],...editions[k]) :
    'url("data:image/svg+xml,' + encodeURIComponent(SHIP_BACK) + '")';
}
