'use strict';
// Ready-made house rules and share codes. Pure: no screen, no storage.
// A share code is "H1-<payload>-<check>". The payload is the rules in a compact form, the check catches typos.
// Anything decoded is rebuilt through Meta.applyChange, so a code can never produce rules the table could not vote in.
const Shed = require('./engine.js');
const Meta = require('./rules-meta.js');

const PRESETS = [
  { id: 'standard', name: 'Standard', blurb: 'The default. 2 resets, 7 means lower (a 7 can go on a 7), 8 skips a go, 10 burns except on a 7, four of a kind burns, ace high, face-down follow-up.', opts: { skipOn: true, skipRank: '8', blindFollow: true } },
  { id: 'house', name: 'House', blurb: 'Standard plus an invisible 4 and a stinger 3.', opts: { transparentOn: true, transparentRank: '4', skipOn: true, skipRank: '8', blindFollow: true, custom: [{ rank: '3', effect: 'stinger', on: true }] } },
  { id: 'classic', name: 'No skip', blurb: 'Standard without the skip on 8. 2 resets, 10 burns, 7 sends it lower.', opts: {} },
  { id: 'plain', name: 'Plain', blurb: 'Only 2, 7 and 10. Four of a kind does not burn.', opts: { fourBurns: false } },
  { id: 'sneaky', name: 'Sneaky 4s', blurb: 'Classic plus an invisible 4. The card underneath still counts.', opts: { transparentOn: true, transparentRank: '4' } },
  { id: 'chaos', name: 'Chaos', blurb: 'Invisible 4, skip on 8, Jacks reverse, Kings make you pick up.', opts: { transparentOn: true, transparentRank: '4', skipOn: true, skipRank: '8', custom: [{ rank: 'J', effect: 'reverse', on: true }, { rank: 'K', effect: 'pickup', on: true }] } },
];

const BASE = { sevensLower: true, lowerRank: '7', transparentOn: false, transparentRank: '4', skipOn: false, skipRank: '8', fourBurns: false, blindFollow: false, custom: [] };
const KEYS = ['sevensLower', 'lowerRank', 'transparentOn', 'transparentRank', 'skipOn', 'skipRank', 'fourBurns', 'blindFollow', 'jokers', 'custom'];
const clone = o => JSON.parse(JSON.stringify(o));

// Fill in every house-rule field, so two settings that mean the same thing look the same.
function normalise(opts) {
  const o = opts || {};
  const v = Shed.validateCustom(o.custom || []).rules;
  // Retire invalid assignments without enabling a different special card.
  const tr = o.transparentRank || '4', sk = o.skipRank || '8';
  const transparentOn = !!o.transparentOn && Meta.PICKABLE.includes(tr);
  const skipOn = !!o.skipOn && Meta.PICKABLE.includes(sk);
  let transparentRank = Meta.PICKABLE.includes(tr) ? tr : '4';
  let skipRank = Meta.PICKABLE.includes(sk) ? sk : '8';
  if (transparentRank === skipRank && !(transparentOn && skipOn)) {
    if (skipOn) transparentRank = Meta.PICKABLE.find(k => k !== skipRank);
    else skipRank = Meta.PICKABLE.find(k => k !== transparentRank);
  }
  return {
    sevensLower: true,
    lowerRank: '7',
    transparentOn, transparentRank, skipOn, skipRank,
    fourBurns: o.fourBurns !== false,
    blindFollow: !!o.blindFollow, jokers:!!o.jokers,
    custom: v.map(r => { const c = { rank: r.rank, on: r.on !== false }; if (r.effect !== undefined) c.effect = r.effect; if (r.power !== undefined) c.power = r.power; return c; }),
  };
}

// Same rules? Ignores a card choice for a rule that is off, and the order of own rules.
function same(a, b) {
  const x = normalise(a), y = normalise(b);
  const side = o => JSON.stringify([o.transparentOn && o.transparentRank, o.skipOn && o.skipRank, o.fourBurns, o.blindFollow, !!o.jokers,
    o.custom.slice().sort((p, q) => (p.rank < q.rank ? -1 : 1)).map(r => [r.rank, r.on, r.effect === undefined ? null : r.effect, r.power === undefined ? null : r.power])]);
  return side(x) === side(y);
}
const find = opts => PRESETS.find(p => same(p.opts, opts)) || null;

// ---------- share code ----------
const b64 = {
  enc(s) { const b = typeof Buffer !== 'undefined' ? Buffer.from(s, 'utf8').toString('base64') : btoa(unescape(encodeURIComponent(s))); return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(s) { const p = s.replace(/-/g, '+').replace(/_/g, '/'); const q = p + '==='.slice((p.length + 3) % 4); return typeof Buffer !== 'undefined' ? Buffer.from(q, 'base64').toString('utf8') : decodeURIComponent(escape(atob(q))); },
};
function check(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return (h % 46656).toString(36).padStart(3, '0'); }
const cleanName = n => String(n == null ? '' : n).replace(/[^\w '&!-]/g, '').trim().slice(0, 24);

function encode(opts, name) {
  const o = normalise(opts);
  const body = { ...(o.jokers?{j:1}:{}), n: cleanName(name), s: 1, t: o.transparentOn ? o.transparentRank : 0, k: o.skipOn ? o.skipRank : 0, f: o.fourBurns ? 1 : 0, b: o.blindFollow ? 1 : 0,
    c: o.custom.map(r => [r.rank, r.effect === undefined ? '' : r.effect, r.power === undefined ? '' : r.power, r.on ? 1 : 0]) };
  const payload = b64.enc(JSON.stringify(body));
  return 'H1-' + payload + '-' + check(payload);
}

const bad = error => ({ ok: false, error });

function decode(code) {
  const raw = String(code == null ? '' : code).replace(/\s+/g, '');
  const m = /^H1-([A-Za-z0-9_-]+)-([0-9a-z]{3})$/.exec(raw);
  if (!m) return bad(/^H\d+-/i.test(raw) && !/^H1-/i.test(raw) ? 'This code is from a newer version' : 'That does not look like a rules code');
  if (check(m[1]) !== m[2]) return bad('The code has a typo in it. Check it and try again');
  let b;
  try { b = JSON.parse(b64.dec(m[1])); } catch (e) { return bad('The code is damaged'); }
  if (!b || typeof b !== 'object' || !Array.isArray(b.c)) return bad('The code is damaged');
  // rebuild from nothing, one rule at a time, so the same laws apply as in a vote
  let o = clone(BASE), r;
  // The two pickers reserve different ranks even when switched off. Restore
  // both choices before validating either so a moved 8 or 4 isn't blocked
  // by the other picker's default. The code omits inactive choices.
  // Older H1 codes could free 7 for another job. Keep their other rules.
  if (b.s !== 1 && String(b.s) !== '7') {
    if (String(b.t) === '7') b.t = 0;
    if (String(b.k) === '7') b.k = 0;
    b.c = b.c.filter(c => !Array.isArray(c) || String(c[0]) !== '7');
  }
  if (b.t) o.transparentRank = String(b.t);
  if (b.k) o.skipRank = String(b.k);
  if (o.transparentRank === o.skipRank && (!b.t || !b.k)) {
    const spare = Meta.PICKABLE.find(k => k !== o.transparentRank);
    o[b.t ? 'skipRank' : 'transparentRank'] = spare;
  }
  const step = ch => { r = Meta.applyChange(o, ch); if (r.ok) o = r.opts; return r.ok; };
  if (b.t) { if (!step({ type: 'flag', key: 'transparentOn', value: true, rank: String(b.t) })) return bad(r.error); }
  if (b.k) { if (!step({ type: 'flag', key: 'skipOn', value: true, rank: String(b.k) })) return bad(r.error); }
  if (b.f === 1) o.fourBurns = true;
  if (b.b === 1) o.blindFollow = true;
  o.jokers = b.j === 1;
  const seen = {};
  for (const c of b.c.slice(0, 20)) {
    if (!Array.isArray(c)) return bad('The code is damaged');
    const [rank, effect, power, on] = c;
    if (seen[rank]) return bad('Two rules on ' + rank);
    seen[rank] = true;
    const spec = { rank, effect: effect === '' ? undefined : effect, power: power === '' ? undefined : power };
    if (on === 0) {
      const v = Shed.validateCustom([Object.assign({}, spec, { on: false })]);
      if (!v.rules.length) return bad('Not a valid rule on ' + rank);
      o.custom = Shed.validateCustom(o.custom.concat(v.rules)).rules;
    } else if (!step(Object.assign({ type: 'addCustom' }, spec))) return bad(r.error);
  }
  return { ok: true, name: cleanName(b.n), opts: normalise(o) };
}

module.exports = { PRESETS, KEYS, normalise, same, find, encode, decode };
