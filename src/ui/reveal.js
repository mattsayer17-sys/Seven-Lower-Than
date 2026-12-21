// The last face-down card of the last two players. Nobody at the table knows what it is, so everyone watches it turn.
// It lifts to the middle face down, hangs there while the heartbeat quickens, then turns over in slow motion.
//   rise    0.0 s  lifts, grows and moves to the centre, still face down (0.6 s), the table dims
//   hold    0.6 s trembles, heartbeat speeds up (lub-dub haptic, quickening)
//   turn    1.0 s  turns over, slowest when edge-on
//   verdict 2.2 s  it hangs face up with a gold glow if it can go, red if it can't
//   release 3.0 s  it plays or gets picked up (Matt, 9 Dec: about 3 s, slow-mo with a heartbeat)
import { FAST, later, store } from './state.js';
import { SFX, buzz } from './audio.js';
import { fxOn } from './fx.js';
import { setTempo } from './beat.js';

// Quicker than before (Matt, 9 Dec: it stayed face down too long): it starts to turn as soon as it lands
export const T = { hold: 600, turn: 1000, verdict: 2200, release: 3000 };

// Is this face-down card the last card of this player?
export function isFinalFlip(g, pi, id) {
  if (!g || g.phase !== 'play' || !fxOn() || FAST) return false;
  if (g.draw.length) return false;
  const p = g.players[pi];
  return !!p && !p.hand.length && !p.up.length && p.down.length === 1 && p.down[0].id === id;
}

// ok: whether the card can go on the pile (decides the verdict glow). render is passed in to avoid an import cycle.
export function finalFlip(id, ok, render, done) {
  if (store.ui.big) return;
  store.ui.busy = true;
  store.ui.sel = [];
  store.ui.drag = store.ui.pd = null;
  const game = store.game;
  const noMatch = !ok && !!game.follow && game.players[game.follow.pi].down.some(c => c.id === id);
  const flip = { id, ok, noMatch, turnMs: T.verdict - T.turn };
  store.ui.big = flip;
  const set = (stage, face) => { Object.assign(flip, { stage, face }); render(); };
  const during = (fn, ms) => later(() => { if (store.ui.big === flip) fn(); }, ms);
  set('rise', false);
  setTempo(620);
  SFX.rise();
  during(() => { set('tease', false); setTempo(430); buzz('heartbeat'); }, T.hold);
  during(() => buzz('heartbeat'), T.hold + 420);
  during(() => buzz('heartbeat'), T.hold + 720);
  during(() => {
    set('turn', true);
    buzz('turn');
    // Start the verdict only once the browser has painted the turn. A busy
    // device or a backgrounded tab may start that animation well after the tap.
    const inner = store.els[id]?.firstElementChild;
    const turn = inner?.getAnimations?.().find(a => a.animationName === 'lastTurn');
    const verdict = () => {
      if (store.ui.big !== flip) return;
      setTempo(0);
      set('verdict', true);
      SFX.verdict(ok);
      buzz(ok ? 'flipok' : 'flipno');
      // A missed follow goes straight to the hand. Never stage it on the pile.
      if (noMatch) {
        during(() => {
          store.ui.big = null;
          done();
        }, store.settings.fast ? 1800 : T.release - T.verdict);
        return;
      }
      during(() => {
        set('land',true);
        // Anchor release to the actual landing render, even on a busy phone.
        requestAnimationFrame(() => during(() => {
          store.ui.big = null;
          done();
        }, 380));
      }, T.release - T.verdict - 380);
    };
    if (turn) turn.finished.then(verdict, verdict);
    else during(verdict, flip.turnMs);
  }, T.turn);
}
