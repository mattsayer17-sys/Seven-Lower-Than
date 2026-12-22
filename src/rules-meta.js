'use strict';
// Pure helpers about house rules: which card holds which rule, and whether a proposed change is allowed.
// Same options object the engine's makeRuleset takes: transparentOn/Rank, skipOn/Rank, fourBurns, custom[].
// Law: a card that already has an active rule cannot be given another one.
const Shed = require('./engine.js');

const FLAGS = ['transparentOn', 'skipOn', 'fourBurns', 'blindFollow'];
const RANK_KEYS = { transparentRank: 'transparentOn', skipRank: 'skipOn' };
const PICKABLE = Shed.PICKABLE;
const LABEL = { transparentOn: 'Invisible card', skipOn: 'Skip a go', fourBurns: 'Four of a kind burns', blindFollow: 'Face-down follow-up' };

const rankOf = (o, key) => (key === 'transparentRank' ? o.transparentRank || '4' : o.skipRank || '8');
const RULE_NAME = { transparentRank: 'the invisible card rule', skipRank: 'the skip a go rule' };
const customActive = r => r && r.on !== false && r.effect && r.effect !== 'none';

// rank -> why it is taken. Setup and the vote both go through this.
function heldRanks(o) {
  const m = { '2': 'the 2s reset rule', '10': 'the 10s burn rule' };
  m['7'] = 'the lower than rule';
  if (o.transparentOn) m[rankOf(o, 'transparentRank')] = 'the invisible card rule';
  if (o.skipOn) m[rankOf(o, 'skipRank')] = 'the skip a go rule';
  for (const r of o.custom || []) if (customActive(r)) m[r.rank] = 'your own rule for ' + r.rank;
  return m;
}

const clone = o => JSON.parse(JSON.stringify(o));
const fail = error => ({ ok: false, error });
const taken = (rank, why) => rank + ' is already used by ' + why;

// Returns { ok: true, opts } with the change applied to a copy, or { ok: false, error }.
function applyChange(opts, change) {
  const o = clone(opts);
  if (!change || typeof change !== 'object') return fail('not a change');
  switch (change.type) {
    case 'format': {
      if (!['classic','extreme','house'].includes(change.value)) return fail('unknown format');
      if ((o.format || 'house') === change.value) return fail('already playing this format');
      // A fixed format owns all its rules. Keep this table's House choices
      // separately so switching back never imports Jokers or discards edits.
      const house = o.format === 'classic' || o.format === 'extreme' ? o.savedHouse : o;
      if (change.value === 'house') return {ok:true,opts:house || {format:'house',skipOn:true,skipRank:'8',blindFollow:true,fourBurns:true,custom:[]}};
      const opts = Shed.formatOptions({format:change.value});
      if (house) opts.savedHouse = {...house,format:'house'};
      return {ok:true,opts};
    }
    case 'flag': {
      if (!FLAGS.includes(change.key) || typeof change.value !== 'boolean') return fail('unknown rule');
      // turning transparent or skip on can also say which card it goes on, in the same vote
      const rk = change.key === 'transparentOn' ? 'transparentRank' : change.key === 'skipOn' ? 'skipRank' : null;
      if (change.rank !== undefined) {
        if (!rk || !change.value) return fail('a card only goes with turning a rule on');
        const moved = applyChange(o, { type: 'rank', key: rk, value: change.rank });
        if (!moved.ok) return moved;
        o[rk] = change.rank;
      }
      if (change.value) {
        // switching on: the card it needs must be free
        const need = change.key === 'transparentOn' ? rankOf(o, 'transparentRank') : change.key === 'skipOn' ? rankOf(o, 'skipRank') : null;
        if (need) {
          const held = heldRanks(Object.assign({}, o, { [change.key]: false }));
          if (held[need]) return fail(taken(need, held[need]));
        }
      }
      o[change.key] = change.value;
      return { ok: true, opts: o };
    }
    case 'rank': {
      if (!Object.hasOwn(RANK_KEYS, change.key)) return fail('unknown rule');
      if (!PICKABLE.includes(change.value)) return fail(change.value + ' cannot hold a house rule');
      // transparent and skip never share a card; no card moves onto one that a rule which is on already holds
      for (const k of Object.keys(RANK_KEYS)) {
        if (k === change.key) continue;
        if (change.value === rankOf(o, k)) return fail(taken(change.value, RULE_NAME[k]));
      }
      const held = heldRanks(Object.assign({}, o, { [RANK_KEYS[change.key]]: false }));
      if (held[change.value] && held[change.value].indexOf('your own') === 0) return fail(taken(change.value, held[change.value]));
      o[change.key] = change.value;
      return { ok: true, opts: o };
    }
    case 'addCustom': {
      const v = Shed.validateCustom([{ rank: change.rank, effect: change.effect, power: change.power }]);
      if (!v.rules.length) return fail('not a valid rule');
      const r = v.rules[0];
      if (r.effect && r.effect !== 'none') {
        const held = heldRanks(o);
        if (held[r.rank]) return fail(taken(r.rank, held[r.rank]));
      }
      o.custom = Shed.validateCustom((o.custom || []).concat([r])).rules;
      return { ok: true, opts: o };
    }
    case 'removeCustom': {
      const before = (o.custom || []).length;
      o.custom = (o.custom || []).filter(r => r.rank !== change.rank);
      return o.custom.length === before ? fail('no rule of your own on ' + change.rank) : { ok: true, opts: o };
    }
    case 'toggleCustom': {
      const r = (o.custom || []).find(x => x.rank === change.rank);
      if (!r || typeof change.value !== 'boolean') return fail('no rule of your own on ' + change.rank);
      if (change.value && r.effect && r.effect !== 'none') {
        r.on = false;
        const held = heldRanks(o);
        if (held[r.rank]) return fail(taken(r.rank, held[r.rank]));
      }
      r.on = change.value;
      return { ok: true, opts: o };
    }
    default:
      return fail('unknown change');
  }
}

// One line a person can read: "Turn on Skip a go (8s)".
function describeChange(change, opts) {
  let o = opts || {};
  switch (change && change.type) {
    case 'format': return 'Switch to ' + ({classic:'Classic',extreme:'Extreme (two Jokers)',house:'House Rules'})[change.value];
    case 'flag': {
      const on = change.value;
      if (change.rank !== undefined) o = Object.assign({}, o, { transparentRank: change.key === 'transparentOn' ? change.rank : o.transparentRank, skipRank: change.key === 'skipOn' ? change.rank : o.skipRank });
      if (change.key === 'transparentOn') return (on ? 'Turn on' : 'Turn off') + ' ' + LABEL.transparentOn + (on ? ' (' + rankOf(o, 'transparentRank') + 's)' : '');
      if (change.key === 'skipOn') return (on ? 'Turn on' : 'Turn off') + ' ' + LABEL.skipOn + (on ? ' (' + rankOf(o, 'skipRank') + 's)' : '');
      return (on ? 'Turn on ' : 'Turn off ') + LABEL[change.key];
    }
    case 'rank': return 'Move ' + (change.key === 'transparentRank' ? LABEL.transparentOn : LABEL.skipOn) + ' to ' + change.value + 's';
    case 'addCustom': return 'Add a rule: ' + Shed.describeRule({ rank: String(change.rank).toUpperCase(), effect: change.effect, power: change.power });
    case 'removeCustom': return 'Remove the rule on ' + change.rank + 's';
    case 'toggleCustom': return (change.value ? 'Turn on' : 'Turn off') + ' the rule on ' + change.rank + 's';
    default: return 'Change the rules';
  }
}

function effectText(r, rank) {
  const e = r.ranks[rank].effect;
  if (e === 'burn') return 'Burns the pile. Discard it and go again';
  if (e === 'joker') return 'Play on anything except a 3 or 7, including an 8 or Joker. Play another Joker or include at least one red card. Matching black cards can join it.';
  if (e === 'transparent' && r.ranks.Joker) return 'Invisible. The card underneath still counts. After a Joker, include at least one red 4.';
  if (e !== 'stinger') return Shed.EFFECT_INFO[e];
  const invisible = Shed.RANK_LIST.filter(k => r.ranks[k].effect === 'transparent');
  const exception = invisible.length ? ' or an invisible ' + invisible.join(' or ') : '';
  return (r.ranks.Joker ? 'Stinger. After a Joker, include a red ' + rank + '. ' : 'Stinger. ') + 'Only another ' + rank + exception + ' can follow. No 2 or 10. Discard the stinger on pickup.';
}

// One line per active rule, for showing the table's current rules.
function summarise(opts) {
  const r = opts && opts.ranks ? opts : Shed.makeRuleset(opts);
  const out = [];
  for (const k of Shed.actionRanks(r)) out.push(k + ': ' + effectText(r, k));
  if (r.fourOfAKindBurns) out.push('Four of a kind in a row burns the pile');
  if (r.blindFollow) out.push('Race a matching blind card before the next player plays. Miss a match and keep only that card, even on your last flip.');
  return out;
}


// The standard game (Matt, 6 Dec): 2 resets, 7 lower than, 8 skip a go, 10 burns, four of a kind burns, ace high, and
// face-down follow-up on (you tap your next face-down card to try it; it is never played for you).
// New players learn this, and every other table is shown as "standard plus" or "standard without".
const STANDARD = { sevensLower: true, lowerRank: '7', skipOn: true, skipRank: '8', transparentOn: false, fourBurns: true, blindFollow: true, custom: [] };

// What this table changes from the standard game: lines it adds, and standard lines it leaves out.
function diffStandard(opts) {
  const mine = summarise(opts), std = summarise(STANDARD);
  return { extra: mine.filter(l => std.indexOf(l) < 0), missing: std.filter(l => mine.indexOf(l) < 0) };
}
const isStandard = opts => { const d = diffStandard(opts); return !d.extra.length && !d.missing.length; };

// The same difference as short lines a player can take in at a glance: "3 = Stinger: only 3 or 4", "8 is a plain card".
function houseLines(opts) {
  const r = opts && opts.ranks ? opts : Shed.makeRuleset(opts);
  const out = [];
  for (const k of Shed.RANK_LIST) { const h = nonStandardHint(r, k); if (h) out.push(h); }
  for (const k of Object.keys(STD_EFFECT)) if (!r.ranks[k].effect) out.push(k + ' is a plain card here');
  if (!r.fourOfAKindBurns) out.push('Four of a kind does not burn');
  if (r.ranks.Joker) out.push(effectText(r,'Joker'));
  if (!r.blindFollow) out.push('No face-down follow-up');
  return out;
}

// One short line for a card whose job is not the standard one, for the first time it lands in a game.
const SHORT = { transparent: 'Invisible: the card under still counts', stinger: 'Stinger', reverse: 'Reverse: play changes direction', again: 'Play again',
  pickup: 'Next player picks up the pile', redNext: 'Next card must be red', blackNext: 'Next card must be black', skip: 'Skip a go', lower: 'Play the same or lower next', reset: 'Reset. Pile stays, any card next', burn: 'Burns the pile' };
const STD_EFFECT = { '2': 'reset', '7': 'lower', '8': 'skip', '10': 'burn' };
function nonStandardHint(ruleset, rank) {
  const e = ruleset && ruleset.ranks && ruleset.ranks[rank] && ruleset.ranks[rank].effect;
  if (!e || STD_EFFECT[rank] === e) return null;
  return rank + ' = ' + effectHint(ruleset, rank);
}
// The caption under a special card the first time it lands in a game: every special card, standard ones too (Matt, 12 Dec).
function effectHint(ruleset, rank) {
  const e = ruleset && ruleset.ranks && ruleset.ranks[rank] && ruleset.ranks[rank].effect;
  if (e === 'joker') return 'Include red or play another Joker';
  if (!e || !SHORT[e]) return null;
  if (e === 'stinger') {
    const invisible = Shed.RANK_LIST.filter(k => ruleset.ranks[k].effect === 'transparent');
    return 'Stinger: only ' + [rank, ...invisible].join(' or ');
  }
  return SHORT[e];
}

module.exports = { effectText, STANDARD, diffStandard, isStandard, houseLines, nonStandardHint, effectHint, FLAGS, RANK_KEYS, PICKABLE, LABEL, heldRanks, applyChange, describeChange, summarise, rankOf };
