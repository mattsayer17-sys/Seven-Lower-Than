import { FAST, store } from './state.js';

// ---------- sound and haptics ----------
// Recorded effects (public/sfx, made once with ElevenLabs) play when they have loaded; until then, or if a
// file can't load (offline first visit, file:// test pages), the synthesised tones below stand in.
let AC = null;
let output = null;
const nativeAudio = () => window.Capacitor?.Plugins?.ShipNative;
let needsActivation = true;
let mix = 0;
function silence() {
  mix++;
  needsActivation = true;
  nativeAudio()?.stopEffects?.().catch(() => {});
  if (!output) return;
  // Retire this mix so queued effects cannot return on unmute.
  const old = output;
  output = null;
  old.gain.setTargetAtTime(0, AC.currentTime, .004);
  setTimeout(() => old.disconnect(), 32);
}
export function setSound(enabled) {
  store.settings.sound = enabled;
  if (!enabled) silence();
  else wakeSound();
}
export function wakeSound(reactivate = false) {
  if (!store.settings.sound || FAST || document.hidden) return;
  if (needsActivation || reactivate) {
    needsActivation = false;
    nativeAudio()?.setAudioSession?.().catch(() => { needsActivation = true; });
  }
  try { ctx(); } catch { /* native effects can still play without Web Audio */ }
}
function unlockSound() {
  if (needsActivation || AC?.state !== 'running') wakeSound();
}
for (const event of ['pointerdown','touchend','keydown']) document.addEventListener(event, unlockSound, {capture:true,passive:true});
document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); else wakeSound(); });
const SAMPLES = ['play', 'deal', 'burn', 'stung', 'pick', 'boom', 'heart', 'win', 'lose', 'rise'];
const BUF = {};
let loading = false;

function ctx() {
  if (!AC || AC.state === 'closed') {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    output = null;
  }
  if (AC.state === 'suspended' || AC.state === 'interrupted') AC.resume().catch(() => {});
  if (!output) {
    output = AC.createGain();
    output.gain.value = .8;
    output.connect(AC.destination);
  }
  if (!loading) loadSamples();
  return AC;
}

function loadSamples() {
  loading = true;
  if (typeof fetch !== 'function' || !/^https?:|^capacitor:/.test(location.protocol)) return;
  for (const name of SAMPLES) {
    fetch('sfx/' + name + '.mp3')
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then(a => new Promise((ok, no) => AC.decodeAudioData(a, ok, no)))
      .then(b => { BUF[name] = b; })
      .catch(() => {});
  }
}

// Plays a recorded effect. Returns false when it isn't available, so the caller falls back to synth.
function sample(name, vol, delay) {
  if (!store.settings.sound || FAST || document.hidden) return true;
  const native = nativeAudio();
  if (native?.playEffect && !delay) {
    const generation = mix;
    native.playEffect({name,volume:.8 * (vol ?? 1)}).catch(() => {
      if (generation === mix && !webSample(name, vol, delay)) tone(460,.12,'triangle',.12,220);
    });
    return true;
  }
  return webSample(name,vol,delay);
}

function webSample(name, vol, delay) {
  if (!store.settings.sound || FAST || document.hidden) return true;
  try {
    ctx();
    const b = BUF[name];
    if (!b) return false;
    const src = AC.createBufferSource(), g = AC.createGain();
    src.buffer = b;
    g.gain.value = vol == null ? 1 : vol;
    src.connect(g);
    g.connect(output);
    src.start(AC.currentTime + (delay || 0));
    return true;
  } catch (e) {
    return false;
  }
}

function tone(f, d, type, vol, slide, delay) {
  if (!store.settings.sound || FAST || document.hidden) return;
  try {
    ctx();
    const t0 = AC.currentTime + (delay || 0),
      o = AC.createOscillator(),
      g = AC.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || .12, t0 + .008);
    g.gain.exponentialRampToValueAtTime(.0001, t0 + d);
    o.connect(g);
    g.connect(output);
    o.start(t0);
    o.stop(t0 + d + .02);
  } catch (e) {}
}

// Haptics: each moment has its own feel. Native (Capacitor Haptics, Core Haptics on iOS) plays the
// step patterns; Android web falls back to vibrate timings; iPhone web has no vibration API, so nothing.
// Haptics follow their own setting, not the sound switch.
const HAPTIC = {
  tick: { steps: [[0, 'tick']], web: 6 },
  play: { steps: [[0, 'light']], web: 8 },
  lock: { steps: [[0, 'medium']], web: 14 },
  bad: { steps: [[0, 'error']], web: 25 },
  burn: { steps: [[0, 'light'], [70, 'medium'], [150, 'heavy']], web: [20, 30, 40] },
  stung: { steps: [[0, 'warning'], [180, 'heavy']], web: [40, 30, 90] },
  pick: { steps: [[0, 'heavy'], [110, 'medium'], [210, 'light']], web: [70, 50, 120] },
  boom: { steps: [[0, 'heavy'], [90, 'heavy'], [200, 'medium'], [320, 'light']], web: [60, 40, 220] },
  // a real lub-dub: a short rumble (the phone's motor running, not a click), a gap, a softer second rumble (9 Dec)
  heartbeat: { steps: [[0, 'vib:70'], [0, 'heavy'], [200, 'vib:40']], web: [70, 130, 40] },
  // 10 or more picked up, by anyone: the OUCH gets a long rumble
  bigpick: { steps: [[0, 'heavy'], [60, 'vib:700']], web: [700] },
  // the final face-down flip: a light lift, a tick as it turns, then the verdict
  lift: { steps: [[0, 'light']], web: 12 },
  turn: { steps: [[0, 'tick']], web: 6 },
  flipok: { steps: [[0, 'success'], [140, 'medium']], web: [25, 60, 25, 60, 60] },
  flipno: { steps: [[0, 'heavy'], [130, 'error']], web: [160, 60, 60] },
  // game over, on every player's phone: five seconds of constant vibration (Matt, 9 Dec)
  win: { steps: [[0, 'success'], [150, 'vib:5000']], web: [5000] },
  lose: { steps: [[0, 'heavy'], [150, 'vib:5000']], web: [5000] }
};
function hapticStep(H, k) {
  // continuous vibration for a set time (Core Haptics on iOS 13+, the vibrator on Android)
  if (k.indexOf('vib:') === 0) return H.vibrate({ duration: +k.slice(4) });
  if (k === 'tick') return H.selectionChanged ? H.selectionChanged() : H.impact({ style: 'LIGHT' });
  if (k === 'success' || k === 'warning' || k === 'error') return H.notification({ type: k.toUpperCase() });
  return H.impact({ style: k.toUpperCase() });
}
function buzz(name) {
  if (store.settings.haptic === false || FAST || name === 'none') return;
  const pat = HAPTIC[name] || HAPTIC.play;
  // the heartbeat goes to the native plugin (Core Haptics on iPhone): a true lub-dub, not a buzz
  const SN = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.ShipNative;
  if (name === 'heartbeat' && SN) { SN.heartbeat().catch(() => {}); return; }
  try {
    const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (H) {
      for (const [t, k] of pat.steps) t ? setTimeout(() => { if (document.hidden || store.settings.haptic === false) return; try { hapticStep(H, k); } catch (e) {} }, t) : hapticStep(H, k);
      return;
    }
    if (navigator.vibrate) navigator.vibrate(pat.web);
  } catch (e) {}
}

function noise(d, vol, delay, lp) {
  if (!store.settings.sound || FAST || document.hidden) return;
  try {
    ctx();
    const t0 = AC.currentTime + (delay || 0),
      n = Math.floor(AC.sampleRate * d),
      b = AC.createBuffer(1, n, AC.sampleRate),
      a = b.getChannelData(0);
    for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = AC.createBufferSource();
    src.buffer = b;
    const f = AC.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(lp || 3000, t0);
    f.frequency.exponentialRampToValueAtTime(300, t0 + d);
    const g = AC.createGain();
    g.gain.value = vol || .1;
    src.connect(f);
    f.connect(g);
    g.connect(output);
    src.start(t0);
  } catch (e) {}
}
// Haptics only confirm your own decisions. Sound carries everything else.
const SFX = {
  play(me) {
    if (!sample('play')) tone(180, .09, 'triangle', .16, 90);
    if (me) buzz('play');
  },
  deal() {
    if (!sample('deal', .8)) tone(1400, .05, 'triangle', .05, 500);
  },
  burn(ev) {
    // fireball: a low whoosh as it falls, a thump as it lands, then the crackle of the pile going up
    if (!sample('burn')) {
      noise(.32, .16, 0, 900);
      tone(110, .22, 'sine', .1, 40, .3);
      noise(.5, .05, .32, 6000);
    }
    if (ev && ev.pi === 0) buzz('burn');
  },
  stung(me) {
    // a flare of flame
    if (!sample('stung')) {
      noise(.45, .12, 0, 1800);
      tone(330, .35, 'sawtooth', .05, 120, .02);
    }
    if (me) buzz('stung');
  },
  pick(me) {
    if (!sample('pick')) {
      tone(260, .18, 'triangle', .12, 150);
      tone(200, .18, 'triangle', .1, 110, .1);
    }
    if (me) buzz('pick');
  },
  skip() {
    tone(760, .1, 'square', .05, 380);
    tone(520, .14, 'square', .05, 220, .08);
  },
  lock() {
    tone(1600, .04, 'square', .06);
    tone(700, .1, 'square', .07, 350, .05);
  },
  again() {
    tone(520, .08, 'triangle', .08);
    tone(780, .1, 'triangle', .08, 0, .07);
  },
  ach() {
    [659, 880, 1175].forEach((f, i) => tone(f, .18, 'triangle', .1, 0, i * .09));
  },
  chat() {
    tone(900, .05, 'sine', .05);
  },
  boom(me) {
    if (!sample('boom')) {
      noise(.8, .2, 0, 900);
      tone(80, .7, 'sine', .22, 28);
      tone(160, .4, 'sawtooth', .06, 50, .02);
    }
    buzz(me === 'big' ? 'bigpick' : me ? 'boom' : 'none');
  },
  bad() {
    tone(120, .14, 'square', .08, 90);
    buzz('bad');
  },
  win() {
    if (!sample('win')) [523, 659, 784, 1047].forEach((f, i) => tone(f, .28, 'triangle', .12, 0, i * .11));
    buzz('win');
  },
  lose() {
    if (!sample('lose')) [392, 330, 262].forEach((f, i) => tone(f, .35, 'sine', .12, 0, i * .18));
    buzz('lose');
  },
  turn() {
    tone(660, .07, 'sine', .07);
  },
  // the final flip: a long rising breath while it hovers, then the verdict
  rise() {
    if (sample('rise')) return;
    tone(180, 1.45, 'sine', .05, 620);
    tone(90, 1.45, 'triangle', .04, 310);
  },
  verdict(ok) {
    if (ok) { tone(523, .5, 'triangle', .12); tone(659, .5, 'triangle', .1, 0, .06); tone(784, .7, 'triangle', .1, 0, .12); }
    else { tone(110, .45, 'sawtooth', .1, 70); tone(82, .6, 'sine', .18, 60, .05); }
  },
  // lub-dub: two low thumps you feel more than hear
  heart() {
    if (sample('heart')) return;
    tone(58, .14, 'sine', .32, 44);
    tone(52, .16, 'sine', .26, 40, .2);
  }
};

export { SFX, buzz };
