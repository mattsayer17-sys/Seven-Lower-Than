// The last face-down card of the last two players. Nobody at the table knows what it is, so everyone watches it turn.
// It lifts to the middle face down, hangs there while the heartbeat quickens, then turns over in slow motion.
//   rise    0.0 s  lifts, grows and moves to the centre, still face down (1.1 s), the table dims
//   hold    1.1 s  hangs face down, trembling, heartbeat speeds up
//   turn    2.0 s  turns over in slow motion, slowest when edge-on (2.8 s)
//   verdict 4.9 s  it hangs face up with a gold glow if it can go, red if it can't
//   release 6.0 s  it plays or gets picked up
import { FAST, later, store } from './state.js';
import { SFX, buzz } from './audio.js';
import { fxOn } from './fx.js';
import { setTempo } from './beat.js';

const T = { hold: 1100, turn: 2000, verdict: 4900, release: 6000 };

// Is this face-down card the last card of one of the last two players?
export function isFinalFlip(g, pi, id) {
  if (!g || g.phase !== 'play' || !fxOn() || FAST) return false;
  if (g.players.filter(p => !p.out).length !== 2 || g.draw.length) return false;
  const p = g.players[pi];
  return !!p && !p.hand.length && !p.up.length && p.down.length === 1 && p.down[0].id === id;
}

// ok: whether the card can go on the pile (decides the verdict glow). render is passed in to avoid an import cycle.
export function finalFlip(id, ok, render, done) {
  const set = (stage, face) => { store.ui.big = { id, stage, face, ok }; render(); };
  set('rise', false);
  setTempo(620);
  SFX.rise();
  later(() => { set('tease', false); setTempo(430); }, T.hold);
  later(() => { set('turn', true); buzz('turn'); }, T.turn);
  later(() => setTempo(0), T.verdict - 200);
  later(() => { set('verdict', true); SFX.verdict(ok); buzz(ok ? 'flipok' : 'flipno'); }, T.verdict);
  later(() => {
    store.ui.big = null;
    done();
  }, T.release);
}
