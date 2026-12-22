import { esc } from './dom.js';

// The sea line ties the two result illustrations together.
const ice = '<path fill="#a8e4ff" d="M6 40 19 21 25 22 35 5 44 11 56 32 62 40Z"/><path fill="#f0fcff" d="m6 40 13-19 6 1L35 5l-4 19-8 4-4-2z"/><path fill="#508cc7" d="m35 5 9 6 12 21 6 8H42l-5-13 6 1z"/><path fill="#71bce3" d="M31 24 23 40h19l-5-13z"/><path fill="#3874ac" d="M11 43h47L34 55z"/>';
const sail = '<path fill="#fff2ce" d="M31 7v26H10Q24 21 31 7"/><path fill="#e2b875" d="M35 11q14 8 20 22H35zM34 3l13 3-13 3z"/><path fill="#f8d594" d="M5 36h57l-11 9H15z"/>';
// Decorative only. Keep the result sheet's height, text and buttons unchanged.
const ribbons = Array.from({length: 32}, (_, i) =>
  '<i style="--x:' + ((i % 2 ? 1 : -1) * (42 + i * 13 % 106)) + 'px;--y:' +
  (18 + i * 23 % 39) + 'px;--lag:' + (i * 43 % 290) + 'ms"></i>').join('');
export function outcome(result, detail) {
  const lost = result === 'mouse';
  const title = lost ? 'You lost, Shiphead!' : result === 'win' ? 'You win!' : 'You’re safe!';
  return '<div class="dbig">' + (result === 'win' ? '<div class="victory-ribbons" aria-hidden="true">' + ribbons + '</div>' : '') + '<svg class="dicon" aria-hidden="true" viewBox="0 0 68 58">' +
    (lost ? ice : sail) + '<path fill="none" stroke="#88d9ee" stroke-width="2.5" stroke-linecap="round" d="M3 44q7-5 15 0t16 0 16 0 15 0M15 51q7 4 15 0t16 0 9 0"/></svg>' +
    '<h2>' + title + '</h2><p>' + esc(detail) + '</p></div>';
}

export const lossDetail = left => left + (left === 1 ? ' card' : ' cards') + ' left. Better luck next time!';
