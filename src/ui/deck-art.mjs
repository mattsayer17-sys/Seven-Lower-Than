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
  red:['#ffdbac','#bc7853','ruby'],
  blue:['#def3ff','#88b4cc','tide'],
  midnight:['#f6dd9a','#ad8846','royal']
};
const pins = {
  ruby:'M0 -7 5 0 0 7 -5 0Z',
  tide:'M-7 -2Q-4 -6 0 -2T7 -2M-7 3Q-4 -1 0 3T7 3',
  royal:'M0 -7C-3 -3 -7 -2 -6 2Q-5 6 -1 3L-2 6H2L1 3Q5 6 6 2C7 -2 3 -3 0 -7Z',
  moon:'M3 -6A6 6 0 1 0 3 6Q-4 0 3 -6Z',
  eclipse:'M-6 0A6 6 0 1 0 6 0A6 6 0 1 0 -6 0M-4 0A4 4 0 1 0 4 0A4 4 0 1 0 -4 0',
  captain:'M-6 4 -7 -4 -3 0 0 -6 3 0 7 -4 6 4ZM-5 6H5'
};
export function engravedBack(bg, edge, ink, trim, pin) {
  const wave = pin==='tide' || pin==='moon';
  const facets = pin==='royal' || pin==='captain';
  const tiles = wave ? 'M-6 6Q0 -4 6 6T18 6M-6 10Q0 0 6 10T18 10' :
    facets ? 'M0 0 6 6 12 0M0 6 6 12 12 6' : 'M0 6Q6 6 6 0Q6 6 12 6Q6 6 6 12Q6 6 0 6Z';
  const frame = facets ? 'M10 20 20 10H80L90 20V120L80 130H20L10 120Z' :
    'M10 24Q24 24 24 10H76Q76 24 90 24V116Q76 116 76 130H24Q24 116 10 116Z';
  const petals = Array.from({length:12},(_,i)=>
    '<ellipse rx="19" ry="33" transform="rotate('+i*15+')"/>').join('');
  const end = `<path d="M21 31Q50 8 79 31M21 34Q50 11 79 34" stroke="${trim}" stroke-width=".75" fill="none"/>
    <path transform="translate(50 28) scale(.79)" d="${pins[pin]}" fill-rule="evenodd" fill="${wave && pin==='tide'?'none':ink}" stroke="${ink}" stroke-width="1.5"/>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140">
    <defs><radialGradient id="shade"><stop stop-color="${bg}"/><stop offset="1" stop-color="${edge}"/></radialGradient>
    <pattern id="tile" width="12" height="12" patternUnits="userSpaceOnUse" x="2" y="4"><path fill="none" stroke="${trim}" stroke-width=".65" d="${tiles}"/></pattern></defs>
    <rect width="100" height="140" rx="9" fill="#f5efdf"/>
    <rect x="4" y="4" width="92" height="132" rx="6" fill="url(#shade)"/>
    <rect x="8" y="8" width="84" height="124" rx="4" fill="url(#tile)" fill-opacity=".34" stroke="${ink}" stroke-width="1.2"/>
    <path d="${frame}" stroke="${trim}" fill="none"/>
    <g transform="translate(50 70)" stroke="${trim}" stroke-width=".72" fill="none">${petals}
      <circle r="26" fill="${edge}" stroke="${ink}" stroke-width="1.4"/>
      <circle r="23" stroke-dasharray="1 2"/></g>
    ${end}<g transform="rotate(180 50 70)">${end}</g>${houseMark(ink,'#fff8e7')}</svg>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}
export function backURI(k) {
  return Object.hasOwn(editions,k) ? engravedBack(...BACKS[k],...editions[k]) :
    'url("data:image/svg+xml,' + encodeURIComponent(SHIP_BACK) + '")';
}
