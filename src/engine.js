// Shiphead engine. Pure logic, no DOM. All rank behaviour comes from the ruleset schema.
(function (root) {
  const SUITS = ['S', 'H', 'D', 'C'];
  const RED = { H: true, D: true };

  // Every rank has a power (its order) and at most one effect. Nothing else in the engine knows about specific ranks.
  const EFFECT_INFO = {
    reset: 'Resets play. The pile stays and any card can follow',
    burn: 'Burns the pile, you go again',
    lower: 'Match or play lower. A match repeats the rule',
    transparent: 'Invisible, the card underneath still counts. Plays on anything',
    skip: 'Skips the next player. With two players, you go again',
    reverse: 'Reverses the direction of play (with 2 players you go again)',
    again: 'You play again',
    pickup: 'Next player must pick up the pile',
    stinger: 'Plays on anything. Only the same rank can be played on it (invisible cards still allowed). Burned, not picked up, if the pile is taken',
    redNext: 'Next card must be red (hearts or diamonds), any rank. Only an invisible card gets round it',
    blackNext: 'Next card must be black (spades or clubs), any rank. Only an invisible card gets round it',
  };
  const EFFECTS = Object.keys(EFFECT_INFO);
  const RANK_LIST = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

  const FIXED = Object.freeze(['2', '7', '10']);
  const PICKABLE = Object.freeze(RANK_LIST.filter(k => !FIXED.includes(k)));

  // Validate rules coming from the UI or from an AI. Returns { rules, rejected }.
  function validateCustom(list) {
    const rules = [], rejected = [];
    if (!Array.isArray(list)) return { rules, rejected: ['not a list'] };
    for (const r of list.slice(0, 20)) {
      const rank = r && String(r.rank).toUpperCase();
      const ok = {};
      if (!RANK_LIST.includes(rank)) { rejected.push('unknown rank ' + (r && r.rank)); continue; }
      if (FIXED.includes(rank)) { rejected.push('fixed rank ' + rank); continue; }
      ok.rank = rank;
      const eff = r.effect === 'none' || r.effect === null || r.effect === '' ? 'none' : r.effect;
      if (r.effect !== undefined) {
        if (eff !== 'none' && !EFFECTS.includes(eff)) { rejected.push('unknown effect ' + r.effect); continue; }
        ok.effect = eff;
      }
      if (r.power !== undefined && r.power !== null) {
        const pw = Number(r.power);
        if (!Number.isFinite(pw) || pw < 1 || pw > 20) { rejected.push('bad power for ' + rank); continue; }
        ok.power = Math.round(pw * 10) / 10;
      }
      if (ok.effect === undefined && ok.power === undefined) { rejected.push('nothing to change for ' + rank); continue; }
      ok.on = r.on === false ? false : true;
      // later rules for the same rank replace earlier ones
      const i = rules.findIndex(x => x.rank === rank);
      if (i >= 0) rules[i] = Object.assign({}, rules[i], ok); else rules.push(ok);
    }
    return { rules, rejected };
  }

  function describeRule(r) {
    const bits = [];
    if (r.effect !== undefined) bits.push(r.effect === 'none' ? 'plain card' : EFFECT_INFO[r.effect].replace(/^./, c => c.toLowerCase()));
    if (r.power !== undefined) bits.push('counts as ' + r.power);
    return r.rank + ': ' + bits.join(', ');
  }

  // House settings remain untouched when a fixed format is selected.
  function formatOptions(o = {}) {
    if (!['classic', 'extreme'].includes(o.format)) return o;
    const extreme = o.format === 'extreme';
    return { format:o.format, name:extreme?'Extreme':'Classic', skipOn:true, skipRank:'8',
      transparentOn:extreme, transparentRank:'4', blindFollow:true, fourBurns:true,
      jokers:extreme, custom:extreme?[{rank:'3',effect:'stinger'}]:[] };
  }
  const actionRanks = rules => Object.keys(rules.ranks).filter(k => rules.ranks[k].effect);
  function makeRuleset(opts) {
    opts = formatOptions(opts || {});
    const ranks = {
      '2': { power: 2, effect: 'reset' },
      '3': { power: 3 }, '4': { power: 4 }, '5': { power: 5 }, '6': { power: 6 },
      '7': { power: 7, effect: 'lower' },
      '8': { power: 8 },
      '9': { power: 9 },
      '10': { power: 10, effect: 'burn' },
      'J': { power: 11 }, 'Q': { power: 12 }, 'K': { power: 13 }, 'A': { power: 14 },
    };
    const tr = opts.transparentRank || '4', sk = opts.skipRank || '8';
    if (opts.transparentOn && PICKABLE.includes(tr)) ranks[tr].effect = 'transparent';
    if (opts.skipOn && PICKABLE.includes(sk)) ranks[sk].effect = 'skip';
    const v = validateCustom(Array.isArray(opts.custom) ? opts.custom.filter(r => r && r.on !== false) : []);
    for (const r of v.rules) {
      if (r.effect !== undefined) ranks[r.rank].effect = r.effect === 'none' ? null : r.effect;
      if (r.power !== undefined) ranks[r.rank].power = r.power;
    }
    if (opts.format === 'extreme') ranks.Joker = { power:15, effect:'joker', extras:2 };
    return {
      ranks,
      ...(opts.format ? {format:opts.format} : {}),
      fourOfAKindBurns: opts.fourBurns !== false,
      blindFollow: !!opts.blindFollow,
      handSize: 3,
      custom: v.rules,
      name: opts.name || 'Classic',
    };
  }

  function mulberry32(a) {
    const next = function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.state = () => a | 0;
    return next;
  }

  function makeDeck(rules) {
    const deck = []; let id = 0;
    for (const s of SUITS) for (const r of RANK_LIST) deck.push({ id: id++, rank: r, suit: s });
    for (const [rank,spec] of Object.entries(rules.ranks)) {
      for (let i=0;i<spec.extras;i++) deck.push({id:id++,rank,suit:'X'});
    }
    return deck;
  }
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // A card the client has not been shown yet (online play) has no rank. It counts as nothing and does nothing.
  const power = (rules, c) => (c.hidden ? 0 : rules.ranks[c.rank].power);
  const effect = (rules, c) => (c.hidden ? null : rules.ranks[c.rank].effect || null);

  // The pile top that matters: skip transparent cards.
  function effectiveTop(rules, pile) {
    for (let i = pile.length - 1; i >= 0; i--) {
      if (effect(rules, pile[i]) !== 'transparent') return pile[i];
    }
    return null;
  }
  function canPlayCard(rules, card, pile) {
    const top = effectiveTop(rules, pile);
    if (!top) return true;
    const ce = effect(rules, card);
    const te = effect(rules, top);
    if (ce === 'joker' && rules.legacyJokerPickup && (te === 'joker' || (te === 'skip' && rules.players === 2))) return false;
    if (ce === 'joker') return te !== 'lower' && te !== 'stinger';
    if (te === 'joker') return !!RED[card.suit];
    // Colour demand: the next card must be that colour, any rank. Only an invisible card plays round it (the demand stays in force underneath).
    if (te === 'redNext' || te === 'blackNext') return ce === 'transparent' || !!RED[card.suit] === (te === 'redNext');
    // Stinger: only the same rank goes on it. An invisible card is the one exception, and the stinger stays in force underneath it.
    if (te === 'stinger') return card.rank === top.rank || ce === 'transparent';
    // The stinger itself goes on anything (except another stinger, handled above).
    if (ce === 'stinger') return true;
    // An invisible card plays on anything, a skip card included (Matt, 25 Nov; the skip has already taken effect).
    if (ce === 'transparent') return true;
    if (ce === 'reset') return true;
    // Lower than: a 10 (or any burn card) can never go on it; a 2 can (Matt, 6 Dec, every mode).
    if (te === 'lower') return ce !== 'burn' && power(rules, card) <= power(rules, top);
    if (ce === 'burn') return true;
    if (te === 'reset') return true;
    return power(rules, card) >= power(rules, top);
  }

  function newGame(opts) {
    opts = opts || {};
    const base = opts.rules || makeRuleset();
    const rules = base.ranks.Joker ? {...base, players:opts.players || 2} : base;
    const rng = mulberry32(opts.seed != null ? opts.seed : (Math.random() * 2 ** 31) | 0);
    const deck = shuffle(makeDeck(rules), rng);
    const n = opts.players || 2;
    const players = [];
    for (let i = 0; i < n; i++) {
      players.push({
        id: i, name: (opts.names && opts.names[i]) || ('P' + i), human: !!(opts.humans && opts.humans[i]),
        hand: [], up: [], down: [], ready: false, out: false,
      });
    }
    for (let k = 0; k < 3; k++) for (const p of players) p.down.push(deck.pop());
    for (let k = 0; k < 3; k++) for (const p of players) p.up.push(deck.pop());
    for (let k = 0; k < rules.handSize; k++) for (const p of players) p.hand.push(deck.pop());
    return {
      rules, rng, players, draw: deck, pile: [], burned: [], phase: 'swap', turn: 0, dir: 1,
      winner: null, loser: null, finished: [], log: [], lastEvent: null, lastBurn: null, turns: 0, stalemate: false, follow: null,
    };
  }

  function sortHand(rules, hand) { hand.sort((a, b) => power(rules, a) - power(rules, b) || a.suit.localeCompare(b.suit)); }

  function swap(g, pi, handCardId, upCardId) {
    if (g.phase !== 'swap') return false;
    const p = g.players[pi];
    const hi = p.hand.findIndex(c => c.id === handCardId), ui = p.up.findIndex(c => c.id === upCardId);
    if (hi < 0 || ui < 0) return false;
    const t = p.hand[hi]; p.hand[hi] = p.up[ui]; p.up[ui] = t;
    return true;
  }

  function cardValue(r, c) {
    const e = effect(r, c);
    if (e === 'burn') return 100; if (e === 'reset') return 99;
    if (e) return 60 + power(r, c) * 0.1;
    return power(r, c);
  }
  // CPU swap: strongest keepers go face up, weakest stay in hand.
  function cpuSwap(g, pi) {
    const p = g.players[pi], r = g.rules;
    // Easy spots one useful swap. Other levels optimise the whole row.
    const swaps = p.rp >= 0.3 ? 1 : 9;
    const value = c => cardValue(r,c);
    for (let guard = 0; guard < swaps; guard++) {
      let bestHand = null, worstUp = null;
      for (const c of p.hand) if (!bestHand || value(c) > value(bestHand)) bestHand = c;
      for (const c of p.up) if (!worstUp || value(c) < value(worstUp)) worstUp = c;
      if (bestHand && worstUp && value(bestHand) > value(worstUp) + 1) swap(g, pi, bestHand.id, worstUp.id); else break;
    }
  }

  function startPlay(g) {
    for (const p of g.players) sortHand(g.rules, p.hand);
    let best = -1, bestPow = Infinity;
    g.players.forEach((p, i) => {
      for (const c of p.hand) {
        if (effect(g.rules, c)) continue;
        if (power(g.rules, c) < bestPow) { bestPow = power(g.rules, c); best = i; }
      }
    });
    g.turn = best < 0 ? 0 : best;
    g.openingRank = best < 0 ? null : g.players[best].hand.find(c => !effect(g.rules, c) && power(g.rules, c) === bestPow).rank;
    g.phase = 'play';
  }

  function zone(g, p) {
    if (p.hand.length) return 'hand';
    if (g.draw.length) return null; // refill must finish before the table unlocks
    if (p.up.length) return 'up';
    if (p.down.length) return 'down';
    return null;
  }

  // Face-up matches can join a play that empties the entire hand without a refill.
  function playPool(g, p) {
    const z = zone(g, p);
    if (z === 'hand' && !g.draw.length && p.hand.every(c => c.rank === p.hand[0].rank)) {
      return p.hand.concat(p.up.filter(c => c.rank === p.hand[0].rank));
    }
    return z === 'hand' || z === 'up' ? p[z] : [];
  }

  // Callers supply a non-empty group of one rank. Only a Joker tests colour collectively.
  function canPlayGroup(rules, cards, pile) {
    const top = effectiveTop(rules, pile);
    if (top && effect(rules, top) === 'joker') return cards.some(c => canPlayCard(rules, c, pile));
    return cards.every(c => canPlayCard(rules, c, pile));
  }

  function legalGroups(g, pi) {
    const p = g.players[pi], z = zone(g, p);
    if (!z || z === 'down') return [];
    const by = {};
    const top = effectiveTop(g.rules, g.pile);
    const joker = top && effect(g.rules, top) === 'joker';
    for (const c of playPool(g, p)) {
      if (g.openingRank && c.rank !== g.openingRank) continue;
      if (!joker && !canPlayCard(g.rules,c,g.pile)) continue;
      if (!joker && p.up.includes(c) && p.hand.some(h=>!canPlayCard(g.rules,h,g.pile))) continue;
      (by[c.rank] = by[c.rank] || []).push(c);
    }
    return Object.values(by).filter(group => !joker || canPlayGroup(g.rules, group, g.pile));
  }

  function canAnyPlay(g, pi) {
    const p = g.players[pi], z = zone(g, p);
    if (z === 'down') return true;
    return legalGroups(g, pi).length > 0;
  }

  function refill(g, p) {
    while (g.draw.length && p.hand.length < g.rules.handSize) p.hand.push(g.draw.pop());
    sortHand(g.rules, p.hand);
  }

  function checkOut(g, pi) {
    const p = g.players[pi];
    if (p.out || p.hand.length || p.up.length || p.down.length) return false;
    p.out = true;
    g.finished.push(pi);
    if (g.winner == null) {
      g.winner = pi;
      // Freeze public card counts when first place is decided. Other seats may play on.
      const rivals = g.players.filter(q => q !== p);
      g.finishStats = {
        blind: ['blind', 'follow'].includes(g.lastEvent.type),
        close: rivals.some(q => q.hand.length + q.up.length + q.down.length === 1),
        sweep: rivals.every(q => q.up.length === 3 && q.down.length === 3)
      };
    }
    const left = g.players.filter(q => !q.out);
    if (left.length <= 1) {
      g.loser = left.length ? left[0].id : g.finished[g.finished.length - 1];
      if (left.length) g.finished.push(g.loser);
      g.phase = 'over';
    }
    return true;
  }

  function nextTurn(g) {
    const n = g.players.length;
    let t = g.turn;
    for (let i = 0; i < n; i++) { t = (t + g.dir + n) % n; if (!g.players[t].out) { g.turn = t; return; } }
  }

  // A loop has to recreate an empty pile after a pickup. Between pickups the
  // stock, burned cards and table rows only move one way. Forget old visits
  // on any such progress. Keep private card identities off projected views.
  function trackLead(g) {
    if (g.online || g.phase !== 'play') return;
    const progress = [g.draw.length, g.burned.length, g.finished.length,
      ...g.players.map(p => p.up.length + p.down.length)].join(',');
    if (progress !== g.progress) {
      g.progress = progress;
      g.progressTurn = g.turns;
      g.leads = [];
      g.repeats = 0;
    }
    if (g.pile.length) return false;
    const key = [g.turn, g.dir, ...g.players.map(p => p.hand.map(c => c.id).sort((a,b) => a-b).join(','))].join('|');
    g.leads.push(key);
    if (g.leads.length > 48) g.leads.shift();
    g.repeats = g.leads.filter(k => k === key).length;
  }

  // One order for storage, projected seat views, local stats and the result sheet.
  // A stopped or incomplete game has no competitive result.
  function finalResult(g) {
    const order = g.finished || [], left = g.left || [];
    if (g.stalemate || order.length !== g.players.length ||
        !g.players.every((_, i) => order.includes(i))) {
      return { finished: [], winner: null, loser: null, stalemate: true };
    }
    const finished = order.filter(i => !left.includes(i)).concat(left.filter(i => order.includes(i)));
    return { finished, winner: finished[0], loser: finished.at(-1), stalemate: false };
  }

  function topFourOfAKind(g) {
    if (!g.rules.fourOfAKindBurns || g.pile.length < 4) return false;
    const n = g.pile.length, r = g.pile[n - 1].rank;
    for (let i = 1; i < 4; i++) if (g.pile[n - 1 - i].rank !== r) return false;
    return true;
  }

  function applyPlayedCards(g, pi, cards) {
    for (const c of cards) g.pile.push(c);
    const last = cards[cards.length - 1];
    let burned = false;
    g.lastBurn = null;
    if (effect(g.rules, last) === 'burn' || topFourOfAKind(g)) {
      g.lastBurn = g.pile.slice();
      for (const c of g.pile) g.burned.push(c);
      g.pile = []; burned = true;
    }
    return burned;
  }

  // Everything that happens after a successful play: who goes next, and the effects of the last card.
  function afterPlay(g, pi, last, burned, ev, count) {
    count = count || 1;
    const out = g.players[pi].out;
    if (g.phase === 'over') return;
    if (burned) { if (out) nextTurn(g); return; }       // burner goes again
    const eff = effect(g.rules, last);
    const active = g.players.filter(q => !q.out).length;
    if (eff === 'again' && !out) { ev.again = true; return; }
    if (eff === 'reverse') {
      g.dir = -g.dir; ev.reversed = true;
      if (active === 2 && !out) { ev.again = true; return; }
    }
    nextTurn(g);
    // Skip cards skip one player per card played together. Invisible cards do the same when two or more go down together.
    const skips = eff === 'skip' ? count : 0;
    if (skips) {
      // Each card skips one more player in turn order, never the player who played them.
      const skipped = [];
      const k = Math.min(skips, Math.max(active - 1, 0));
      for (let i = 0; i < k; i++) { skipped.push(g.turn); nextTurn(g); }
      if (skipped.length) { ev.skipped = skipped[0]; ev.skippedAll = skipped; }
    }
    if (eff === 'pickup' && g.pile.length) {
      const v = g.players[g.turn];
      const t = takePile(g, v);
      ev.forced = { pi: v.id, count: t.taken.length, cards: t.taken, stingers: t.stingers };
      nextTurn(g);
    }
  }

  // A blind continuation is optional. Preview the next seat without changing
  // the pile, direction or follow until that seat commits a valid move.
  function canAct(g, pi) {
    if (g.phase !== 'play' || !g.players[pi] || g.players[pi].out) return false;
    if (g.turn === pi) return true;
    const f = g.follow;
    if (!f || effect(g.rules, f.last) === 'pickup') return false;
    const preview = { ...g };
    afterPlay(preview, f.pi, f.last, false, {}, f.count);
    return preview.turn === pi;
  }
  function takeTurn(g, pi) {
    if (!g.follow || g.follow.pi === pi) return;
    const f = g.follow;
    g.follow = null;
    afterPlay(g, f.pi, f.last, false, {}, f.count);
  }
  // An accepted group already met the Joker demand. Invisible matches
  // can still join that group while the Joker stays active for the next player.
  function legalAddition(g, c) {
    return canPlayCard(g.rules, c, g.pile) || effect(g.rules, c) === 'transparent';
  }
  function canAdd(g, pi, c) {
    const ev = g.lastEvent, top = g.pile[g.pile.length - 1];
    return !!(g.phase === 'play' && !g.follow && g.turn !== pi && ev && ev.type === 'play' &&
      ev.pi === pi && !ev.burned && !ev.forced && !g.players[pi].out && top &&
      top.id === ev.cards[ev.cards.length - 1].id && c && !c.hidden && c.rank === top.rank &&
      playPool(g, g.players[pi]).includes(c) && legalAddition(g, c));
  }

  function play(g, pi, cardIds) {
    const add = g.turn !== pi && g.players[pi] && canAdd(g, pi, playPool(g, g.players[pi]).find(c => c.id === cardIds[0]));
    if (!add && !canAct(g, pi)) return { ok: false, err: 'not your turn' };
    if (followOpen(g, pi)) return { ok: false, err: 'try a face-down card or tap Done' };
    const p = g.players[pi], z = zone(g, p);
    if (z !== 'hand' && z !== 'up') return { ok: false, err: 'bad zone' };
    if (new Set(cardIds).size !== cardIds.length) return { ok: false, err: 'bad cards' };
    const pool = playPool(g, p);
    const cards = cardIds.map(id => pool.find(c => c.id === id));
    if (!cards.length || cards.some(c => !c)) return { ok: false, err: 'bad cards' };
    if (cards.some(c => c.rank !== cards[0].rank)) return { ok: false, err: 'mixed ranks' };
    if (g.openingRank && cards[0].rank !== g.openingRank) return { ok: false, err: 'wrong opening rank' };
    if (cards.some(c => p.up.includes(c)) && !p.hand.every(c => cardIds.includes(c.id))) return { ok: false, err: 'bad cards' };
    if (add ? !cards.every(c => legalAddition(g, c)) : !canPlayGroup(g.rules, cards, g.pile)) {
      if (!add && z === 'up' && g.pile.length && cards.every(c => !legalGroups(g, pi).flat().includes(c)))
        return collectPickup(g, pi, cards);
      return { ok:false, err:'illegal' };
    }
    const count = cards.length + (add ? g.lastEvent.count || g.lastEvent.cards.length : 0);
    if (add) {
      if (g.lastEvent.reversed) g.dir = -g.dir;
      g.turn = pi;
    } else takeTurn(g, pi);
    g.openingRank = null;
    const zones = cards.map(c => (p.hand.includes(c) ? 'hand' : 'up'));
    p.hand = p.hand.filter(c => !cardIds.includes(c.id));
    p.up = p.up.filter(c => !cardIds.includes(c.id));
    const burned = applyPlayedCards(g, pi, cards);
    if (z === 'hand') refill(g, p);
    g.turns++;
    const ev = { type: 'play', pi, cards, burned, from: z, zones };
    if (add) ev.count = count;
    g.lastEvent = ev;
    const out = checkOut(g, pi);
    // Re-entering the blind stage after playing a pickup also opens the match race.
    if (g.rules.blindFollow && zone(g, p) === 'down' && !burned && !out && g.phase === 'play' &&
        !skipsEveryone(g, cards[0], count)) {
      g.follow = { pi, rank: cards[0].rank, count, last: cards[cards.length - 1] };
      // A skip back to the same player is a fresh turn after a hand play.
      if (zones.includes('up') || g.players.some((_, i) => i !== pi && canAct(g, i))) {
        ev.open = true;
        return { ok: true, burned, event: ev, out, over: false };
      }
      g.follow = null;
    }
    afterPlay(g, pi, cards[cards.length - 1], burned, ev, count);
    trackLead(g);
    return { ok: true, burned, event: ev, out, over: g.phase === 'over' };
  }

  // Face-down follow-up (house rule blindFollow). After a face-down card, or your last face-up card, goes on, the go stays open: the player may tap
  // another face-down card. Only the final card turns publicly. Same rank and allowed on the pile: it goes on and they may try again.
  // Anything else goes into their hand and the go ends. Or they tap Done. g.follow holds the open go:
  // { pi, rank, count, last } where count is how many cards went on this go and last is the last one (for its effect).
  function followOpen(g, pi) { return !!g.follow && g.follow.pi === pi; }
  // With every opponent skipped, the next blind card starts a new turn.
  // It must beat the pile, but it need not match the skip rank.
  function skipsEveryone(g, card, count) {
    return effect(g.rules, card) === 'skip' && count >= g.players.filter(p => !p.out).length - 1;
  }
  // close the open go: the cards that went on take effect now (skips, reverse, play again), then the turn moves
  function closeFollow(g, pi, burned, ev) {
    const f = g.follow;
    g.follow = null;
    afterPlay(g, pi, f.last, burned, ev, f.count);
    trackLead(g);
  }
  function followFlip(g, pi, cardId) {
    const p = g.players[pi], f = g.follow;
    const c = p.down.find(x => x.id === cardId);
    if (!c) return { ok: false, err: 'no card' };
    p.down = p.down.filter(y => y.id !== c.id);
    if (p.known) p.known = p.known.filter(id => id !== c.id);
    if (c.rank === f.rank && canPlayCard(g.rules, c, g.pile)) {
      const burned = applyPlayedCards(g, pi, [c]);
      f.count++; f.last = c;
      const ev = { type: 'follow', pi, card: c, matched: true, burned, count: f.count };
      g.lastEvent = ev;
      const out = checkOut(g, pi);
      if (burned || out || !p.down.length || g.phase === 'over' || skipsEveryone(g, c, f.count)) closeFollow(g, pi, burned, ev);
      else ev.open = true;
      return { ok: true, burned, event: ev, out, over: g.phase === 'over' };
    }
    p.hand.push(c);
    sortHand(g.rules, p.hand);
    // A miss costs only this card. Preserve the public final reveal and keep earlier misses private.
    const ev = { type: 'follow', pi, card: c, matched: false, hidden: p.down.length > 0, count: f.count };
    g.lastEvent = ev;
    closeFollow(g, pi, false, ev);
    return { ok: true, event: ev, over: g.phase === 'over' };
  }
  // No Done button. A CPU can decline the optional match, as a human can by waiting.
  function followDone(g, pi) {
    if (g.phase !== 'play' || g.turn !== pi || !followOpen(g, pi)) return { ok: false, err: 'nothing to finish' };
    const ev = { type: 'follow', pi, done: true, count: g.follow.count };
    g.lastEvent = ev;
    closeFollow(g, pi, false, ev);
    return { ok: true, event: ev, over: g.phase === 'over' };
  }

  // Backwards-compatible action name for older tables.
  function raceTap(g, pi, cardId) {
    if (!g.follow || g.follow.pi === pi) return { ok: false, err: 'no race' };
    return playBlind(g, pi, cardId);
  }

  function playBlind(g, pi, cardId) {
    if (!canAct(g, pi)) return { ok: false, err: 'not your turn' };
    const p = g.players[pi];
    if (zone(g, p) !== 'down') return { ok: false, err: 'bad zone' };
    // The type of turn, not the number of remaining cards, determines the penalty.
    if (followOpen(g, pi)) return followFlip(g, pi, cardId);
    const c = p.down.find(x => x.id === cardId);
    if (!c) return { ok: false, err: 'no card' };
    takeTurn(g, pi);
    p.down = p.down.filter(y => y.id !== c.id);
    if (p.known) p.known = p.known.filter(id => id !== c.id);
    g.turns++;
    if (canPlayCard(g.rules, c, g.pile)) {
      const burned = applyPlayedCards(g, pi, [c]);
      const ev = { type: 'blind', pi, cards: [c], burned, success: true };
      g.lastEvent = ev;
      const out = checkOut(g, pi);
      // the go stays open for a follow-up try (a burn already means going again, so no follow-up then)
      if (g.rules.blindFollow && !burned && !out && p.down.length && g.phase === 'play' && !skipsEveryone(g, c, 1)) {
        g.follow = { pi, rank: c.rank, count: 1, last: c };
        ev.open = true;
        return { ok: true, burned, event: ev, out, over: false };
      }
      afterPlay(g, pi, c, burned, ev, 1);
      trackLead(g);
      return { ok: true, burned, event: ev, out, over: g.phase === 'over' };
    }
    const stung = stungTop(g);
    const t = takePile(g, p, [c]);
    const ev = { type: 'blind', pi, cards: [c], ...(p.down.length ? {hidden:true} : {}), success: false, picked: t.taken.length, stung, stingers: t.stingers };
    g.lastEvent = ev;
    nextTurn(g);
    trackLead(g);
    return { ok: true, event: ev, over: g.phase === 'over' };
  }

  // True when the pile top is a stinger, so anyone who can't match it is stung.
  function stungTop(g) { const t = effectiveTop(g.rules, g.pile); return !!t && effect(g.rules, t) === 'stinger'; }
  // Picking up the pile: every card goes to the hand except stingers, which are used up and go to the burn pile.
  function takePile(g, p, extra) {
    const all = g.pile;
    g.pile = [];
    const taken = [], gone = [];
    for (const c of all) (effect(g.rules, c) === 'stinger' ? gone : taken).push(c);
    taken.push(...(extra || []));
    for (const c of gone) g.burned.push(c);
    p.hand.push(...taken);
    sortHand(g.rules, p.hand);
    return { taken, stingers: gone.length };
  }

  // force skips the 'you can play' check. Online, the client replays another player's pick-up without seeing their hand.
  function pickUp(g, pi, force, faceId) {
    if (!canAct(g, pi)) return { ok: false, err: 'not your turn' };
    if (followOpen(g, pi)) return { ok: false, err: 'try a face-down card or tap Done' };
    const p = g.players[pi];
    if (!g.pile.length) return { ok: false, err: 'empty pile' };
    if (faceId == null && !force && canAnyPlay(g, pi)) return { ok:false, err:'you can play' };
    // CPU and legacy pickup requests have no selection. Use the first
    // blocked card only on the face-up turn. Forced card effects are separate.
    const table = zone(g,p) === 'up';
    const face = faceId != null ? p.up.find(c => c.id === faceId) : table && !force ? p.up[0] : null;
    if (faceId != null && (!table || !face || legalGroups(g, pi).flat().includes(face) || g.openingRank))
      return { ok:false, err:'bad face-up attempt' };
    return collectPickup(g, pi, face ? [face] : []);
  }

  function collectPickup(g, pi, faces) {
    const p = g.players[pi];
    takeTurn(g, pi);
    const stung = stungTop(g);
    for (const face of faces) p.up.splice(p.up.indexOf(face),1);
    const t = takePile(g, p, faces);
    g.turns++;
    const ev = { type: 'pickup', pi, count: t.taken.length, stung, stingers: t.stingers };
    if (faces.length === 1) ev.faceId = faces[0].id;
    if (faces.length > 1) ev.faceIds = faces.map(c => c.id);
    g.lastEvent = ev;
    nextTurn(g);
    trackLead(g);
    return { ok: true, event: ev, over: g.phase === 'over' };
  }

  // ---------- CPU ----------
  // Compare legal leads using only our visible cards, public rows and counts.
  function hardLead(g, pi, sorted, rivals) {
    const p = g.players[pi], r = g.rules;
    const late = !g.draw.length;
    const threat = late && rivals.some(q => q.hand.length + q.up.length + q.down.length <= 3);
    let best = sorted[0], high = -Infinity;
    for (const group of sorted) {
      const c = group[0], e = effect(r, c), pile = g.pile.concat(group);
      const four = topFourOfAKind({rules:r, pile});
      const burn = four || e === 'burn';
      const again = burn || e === 'again' || (e === 'skip' && group.length >= rivals.length) ||
        (rivals.length === 1 && (e === 'reverse' || e === 'pickup'));
      const hand = p.hand.filter(x => !group.includes(x));
      const next = hand.length ? hand : p.up.filter(x => !group.includes(x));
      if (late && !next.length && !p.down.length) return group;
      const canLead = again && (burn || e === 'pickup' || next.some(x => canPlayCard(r,x,pile)));
      // Lead a skip into a playable finish, never into a forced pickup if avoidable.
      if (late && canLead && next.length && !p.down.length &&
          next.every(x => x.rank === next[0].rank && (burn || e === 'pickup' || canPlayCard(r,x,pile)))) return group;
      let score = 9 * (group.length - 1) - power(r,c);
      if (four) score += 100;
      else if (again && !canLead && late && next.length) score -= 100;
      else if (e === 'pickup') score += 50;
      else if (e === 'burn') score += late && !next.length ? 70 : -45;
      else if (e === 'reset') score -= 40;
      else if (again) score += late && canLead ? 24 : -18;
      else if (e === 'stinger' || e === 'joker') score += threat ? 45 : -25;
      else if (e) score -= 8;
      if (late && !again && e !== 'pickup') {
        const preview = { ...g, follow:null, turn:pi, pile };
        afterPlay(preview, pi, c, false, {}, group.length);
        const q = g.players[preview.turn];
        if (!q.hand.length && q.up.length && !q.up.some(x => canPlayCard(r,x,pile))) score += 90;
        if (late && !e && (threat || !q.hand.length || !p.hand.length)) score += 2 * power(r,c);
      }
      if (score > high) { high = score; best = group; }
    }
    return best;
  }

  function cpuChoose(g, pi) {
    const p = g.players[pi], r = g.rules, z = zone(g, p);
    if (followOpen(g, pi)) {
      // Waiting keeps the last card secret and lets a future turn use any
      // legal rank. Never inspect the blind rank when deciding whether to try.
      const wait = p.rp != null && (p.rp <= 0.02 || (p.rp < 0.3 && g.pile.length >= 6));
      if (wait && p.down.length === 1 && g.players.some((_,i) => i !== pi && canAct(g,i))) return { kind: 'done' };
      if (p.down.length) return { kind: 'blind', id: p.down[Math.floor(g.rng() * p.down.length)].id };
      return { kind: 'done' };
    }
    if (z === 'down') {
      // a card it has already seen and can play goes first; otherwise a random face-down card
      const seen = (p.known || []).map(id => p.down.find(c => c.id === id)).filter(c => c && canPlayCard(r, c, g.pile));
      if (seen.length) return { kind: 'blind', id: seen[0].id };
      const c = p.down[Math.floor(g.rng() * p.down.length)];
      return { kind: 'blind', id: c.id };
    }
    const groups = legalGroups(g, pi);
    if (!groups.length) return { kind: 'pickup' };
    const rankVal = grp => cardValue(r, grp[0]);
    const sorted = groups.slice().sort((a, b) => rankVal(a) - rankVal(b));
    const rivals = g.players.filter((q,i) => i !== pi && !q.out);
    const hard = p.rp != null && p.rp <= 0.02;
    let pick = sorted[0];
    if (hard) {
      if (sorted.length > 1) pick = hardLead(g, pi, sorted, rivals);
      // Spend one 10 at a time while drawing. Keep the other for a later escape.
      if (g.draw.length && pick.length > 1 && effect(r,pick[0]) === 'burn') pick = pick.slice(0,1);
    } else {
      if (sorted.length > 1 && g.rng() < (p.rp != null ? p.rp : 0.12)) pick = sorted[Math.floor(g.rng() * sorted.length)];
      const oppMin = Math.min(...rivals.map(q => q.hand.length + q.up.length + q.down.length));
      const bigPile = g.pile.length >= 6;
      const burner = sorted.find(grp => effect(r, grp[0]) === 'burn');
      const tactical = p.rp == null || p.rp < 0.3;
      if (tactical && burner && (bigPile || oppMin <= 3) && sorted.length > 1) pick = burner;
      const joker = sorted.find(grp => effect(r,grp[0])==='joker');
      if (joker && tactical && oppMin<=2 && !burner) pick=joker;
      const weapon = sorted.find(grp => effect(r, grp[0]) === 'pickup');
      if (weapon && (g.draw.length < 10 || (tactical && bigPile))) pick = weapon;
    }
    // Try another legal lead when hands repeat. Singles can also
    // break a cycle when the only playable group is a pair or triple.
    if (g.turns - g.progressTurn >= 60) {
      // Vary both rank and group size while the stock and table stay unchanged.
      const group = sorted[Math.floor(g.rng() * sorted.length)];
      pick = group.slice(0, 1 + Math.floor(g.rng() * group.length));
    } else if (g.repeats >= 3) {
      const options = sorted.filter(group => group !== pick);
      for (const group of sorted) if (group.length > 1) options.push(group.slice(0, 1));
      if (options.length) pick = options[(g.repeats - 3) % options.length];
    }
    // A strategy may shorten a group to a black-only prefix. Restore the
    // complete legal group, including any required hand cards before face-up.
    if (!canPlayGroup(r, pick, g.pile)) pick = groups.find(group => group.includes(pick[0]));
    return { kind: 'play', ids: pick.map(c => c.id) };
  }

  function cpuTurn(g, pi) {
    const d = cpuChoose(g, pi);
    if (d.kind === 'blind') return playBlind(g, pi, d.id);
    if (d.kind === 'done') return followDone(g, pi);
    if (d.kind === 'pickup') return pickUp(g, pi);
    return play(g, pi, d.ids);
  }

  const api = { formatOptions, actionRanks, finalResult, canAct, canAdd, FIXED, PICKABLE, playPool, sortHand, SUITS, RED, EFFECTS, EFFECT_INFO, RANK_LIST, validateCustom, describeRule, makeRuleset, newGame, swap, cpuSwap, startPlay, zone, legalGroups, canAnyPlay, canPlayCard, canPlayGroup, play, playBlind, raceTap, followDone, pickUp, cpuChoose, cpuTurn, effectiveTop, power, effect, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Shed = api;
})(typeof window !== 'undefined' ? window : globalThis);
