import Shed from '../engine.js';
import Meta from '../rules-meta.js';
import { esc } from './dom.js';
import { displayCard, RSYM } from './cards.js';

function example(rules) {
  // Prefer the familiar 6 / 8 / 4. A table may have made 4 invisible or 6 a Stinger.
  const ranks = Shed.RANK_LIST;
  const card = (rank, suit) => ({ rank, suit });
  for (const rank of ['6', ...ranks]) {
    const top = card(rank, 'S');
    if (Shed.effect(rules, top)) continue;
    const legal = k => Shed.canPlayCard(rules, card(k, 'H'), [top]);
    const yes = ['8', ...ranks].find(k => ranks.indexOf(k) > ranks.indexOf(rank) && legal(k) &&
      (!rules.ranks[k].effect || rules.ranks[k].effect === 'skip'));
    const no = ['4', ...ranks].find(k => !rules.ranks[k].effect && !legal(k));
    if (!yes || !no) continue;
    return [[rank,'S','On the pile'],[yes,'H','✓ Can play'],[no,'C','× Too low']];
  }
  // Highly customised tables can have fewer than three ordinary ranks.
  const top = card('A','S');
  const next = ranks.flatMap(rank => ['H','C'].map(s => card(rank,s))).find(c => Shed.canPlayCard(rules,c,[top]));
  return [['A','S','On the pile'],[next.rank,next.suit,'✓ Can play']];
}

export function guideHTML(rules) {
  const face = (rank, suit) => '<span class="guideFace" role="img" aria-label="' + rank + '">' + displayCard(rank, suit) + '</span>';
  const moves = example(rules).map(([rank,suit,label]) => '<div>' + face(rank,suit) + label + '</div>').join('');
  const actions = Shed.actionRanks(rules).map((rank, i) => {
    const effect = rules.ranks[rank].effect;
    return '<li>' + face(rank, i % 2 ? 'D' : 'S') + '<span aria-hidden="true" class="rl-sym ' + effect + '">' +
      (RSYM[effect] || '') + '</span><span>' + esc(Meta.effectText(rules, rank)) + '</span></li>';
  }).join('');
  return `<div class="guide">
    <button id="pmDone" class="lnk">‹ Back</button>
    <h2>How to play</h2>
    <p><strong>Get rid of all your cards.</strong> The last player holding cards is the Shiphead.</p>
    <div class="guideMoves">${moves}</div>
    <p>Match the pile or play higher. Play cards of the same rank together. If you can’t play, pick up the pile.</p>
    <h3>Your path to the last card</h3>
    <ol>
      <li><strong>Swap first.</strong> Trade cards between your hand and your three face-up cards. Lock in when you’re ready.</li>
      <li><strong>Play from your hand.</strong> Draw back to three while the deck lasts.</li>
      <li><strong>Play face up.</strong> Wait until the draw pile and your hand are empty. If you try a face-up card that cannot be played, take that card and the pile into your hand. One exception applies when the deck runs out. If all your remaining hand cards match, you can play them all with any matching face-up cards.</li>
      <li><strong>Flip blind.</strong> After your hand and face-up cards, check a hidden card privately. Play it if legal. Otherwise keep it and pick up the pile. Everyone sees your final flip in slow motion.</li>
    </ol>
    <h3>${rules.format==='extreme' ? 'Extreme' : rules.format==='house' ? 'House Rules' : Meta.isStandard(rules) ? 'Classic' : 'House Rules'} · Action cards</h3>
    <p><strong>On a 7, you can play a 2 but never a 10.</strong> Even under invisible cards, the 7 still counts.</p>
    <ul>${actions}</ul>
    <details><summary>Starting and special plays</summary>
      <p>The lowest ordinary card starts.${Shed.RANK_LIST.every(k => rules.ranks[k].power <= rules.ranks.A.power) ? ' Ace is high.' : ''}</p>
      ${rules.fourOfAKindBurns ? '<p>Four in a row of the same rank burn the pile. Play again.</p>' : ''}
      ${rules.blindFollow ? '<p>When only blind cards remain, try a match before the next player plays. A match plays immediately. If you miss, keep just that card, even on your final flip. Only the final flip is public on a miss. If you skip everyone, you get a fresh turn and can play any legal card.</p>' : ''}
      <small class="guideDedication">For Tali</small>
    </details>
    <details><summary>How are the cards shuffled?</summary>
      <p>Shiphead uses the Fisher–Yates shuffle. Each spot in the deck gets a card picked at random from those still available.</p>
      <p>Your device shuffles solo games. The server shuffles online games. Difficulty changes how the computer plays, never which cards it gets. The Daily Deal gives everyone the same starting cards.</p>
      <p>Shiphead uses pseudorandom numbers and has no casino certification.</p>
    </details>
    <button class="btn primary" id="pmWatch">Play tutorial</button>
  </div>`;
}
