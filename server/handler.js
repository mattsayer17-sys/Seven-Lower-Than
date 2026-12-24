'use strict';
// Everything the edge function does, minus the web plumbing. `db` is a Supabase-style client (service role).
// handle() returns { status, body }. The same code runs under test against an in-memory db.
const SaveFields = require('../src/savefields.js');
const Shed = require('../src/engine.js');
const T = require('./table.js');
const Room = require('../src/room.js');
const Names = require('../src/names.js');
const Reactions = require('../src/reactions.js');

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 5 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
const reply = (body, status = 200) => ({ status, body });
const SAVE_MAX = 200000; // bytes of saved progress per account (a heavy player's profiles are about 20 KB)
const H2H_PAGE = 200; // up to four opponents each, below the 1,000 row response limit

// Abuse and cost limits. Fixed windows counted in the database (shed_hit), so they hold across edge function instances.
const LIMITS = {
  user: [120, 60],      // any request: 120 a minute per user (a fast game is well under 40)
  ip: [3000, 60],       // any request: 3,000 a minute per network. Mobile carriers put many players behind one address, so
                        // this only stops a flood; the per-user limit above does the real work (raised from 600, 6 Dec)
  create: [20, 3600],   // new tables and rematches: 20 an hour per user
  join: [60, 3600],     // sitting down: 60 an hour per user
  report: [10, 3600],   // reports: 10 an hour per user
};
const REPORT_REASONS = ['name', 'behaviour', 'cheating', 'other'];
const BOT_GAP_MS = 700;     // the computer waits this long after the last move, so every move can be seen
const IDLE_MS = 90 * 1000;  // a player who hasn't moved for this long has their go played for them
const IDLE_STRIKES = 3;     // after this many, the computer takes their seat for the rest of the game
const BOT_NAMES = ['Ace', 'Jack', 'Queenie', 'Kingsley'];
const MAX_HOSTING = 3;  // tables in the lobby or playing that one user hosts
const MAX_SEATED = 8;   // unfinished tables one user sits at
async function over(db, key, [n, secs]) {
  if (!db.rpc) return false;
  const r = await db.rpc('shed_hit', { p_key: key, p_limit: n, p_window: secs });
  return r.data === false; // a database hiccup lets the request through rather than lock everyone out
}
async function openCounts(db, uid) {
  const hosting = ((await db.from('shed_tables').select('code,status').eq('host', uid)).data || []).filter(t => t.status !== 'over').length;
  const seated = (await db.from('shed_seats').select('code').eq('user_id', uid)).data || [];
  const tabs = seated.length ? (await db.from('shed_tables').select('code,status').in('code', seated.map(s => s.code))).data || [] : [];
  return { hosting, seated: tabs.filter(t => t.status !== 'over').length };
}

// House rule votes before the game starts. The same Room reducer solo play uses, run here with the server's clock.
// Each write is checked against `rev`, so two people voting at the same instant cannot overwrite each other.
async function roomAct(db, table, seats, uid, action) {
  const pr = await db.from('shed_profiles').select('id,name,bot').in('id', seats.map(x => x.user_id));
  const nm = Object.fromEntries((pr.data || []).map(x => [x.id, x.name]));
  const bot = new Set((pr.data || []).filter(x => x.bot).map(x => x.id));
  // the computer players sit at the table but don't vote
  const room = Room.createRoom({ hostId: table.host, players: seats.filter(x => !bot.has(x.user_id)).map(x => ({ id: x.user_id, name: nm[x.user_id] || 'Player' })), opts: table.rules });
  room.vote = table.vote || null;
  if (room.vote?.change.type === 'format') {
    const arrivals = room.players.map(p=>p.id).filter(id=>!room.vote.voters.includes(id));
    if (arrivals.length) room.vote = {...room.vote,voters:room.vote.voters.concat(arrivals)};
  }
  room.voteSeq = table.vote_seq || 0;
  const now = Date.now();
  let r = Room.reduce(room, { type: 'tick' }, now), state = r.state, events = r.events;
  let rejected = null;
  if (action) {
    r = Room.reduce(state, Object.assign({}, action, { by: uid }), now);
    state = r.state;
    rejected = r.events.find(e => e.type === 'rejected') || null;
    events = events.concat(r.events);
  }
  const result = events.filter(e => e.type === 'result').pop();
  const changed = result?.applied || state.vote !== (table.vote || null) || state.voteSeq !== room.voteSeq;
  let next = table;
  if (changed) {
    const rules = result?.applied ? T.cleanRules(state.opts) : table.rules;
    if (result?.applied && state.opts.savedHouse) rules.savedHouse = T.cleanRules(state.opts.savedHouse);
    const patch = { rules, vote: state.vote, vote_seq: state.voteSeq, note: result ? result.text : table.note || '', rev: (table.rev || 0) + 1 };
    const up = await db.from('shed_tables').update(patch).eq('code', table.code).eq('status','lobby').eq('rev', table.rev || 0).select('code');
    if (!up.data || !up.data.length) return { status: 409, body: { error: 'Out of date, try again' } };
    next = Object.assign({}, table, patch);
  }
  if (rejected) return { status: 400, body: { error: rejected.reason.charAt(0).toUpperCase() + rejected.reason.slice(1) }, table: next };
  return { status: 200, body: { ok: true }, table: next };
}

// The computer players are real (non-anonymous) accounts flagged bot, made once on first use, so seats and results
// work exactly as they do for people.
async function bots(db) {
  let have = (await db.from('shed_profiles').select('id,name').eq('bot', true)).data || [];
  for (const name of BOT_NAMES) {
    if (have.some(b => b.name === name)) continue;
    const u = await db.auth.admin.createUser({ email: 'cpu-' + name.toLowerCase() + '@bots.playshiphead.com', email_confirm: true, user_metadata: { bot: true } });
    const id = u && u.data && u.data.user && u.data.user.id;
    if (!id) continue;
    await db.from('shed_profiles').upsert({ id, name, avatar: '🤖', bot: true });
    have = have.concat({ id, name });
  }
  return have;
}

// Write a moved-on game: version check, results (leavers last) before views, views, status.
async function saveGame(db, code, g, prev) {
  // Preserve public moves between polls, starting at the last opposing play.
  // Never include private misses, hands, or unplayed cards in this stream.
  const e=g.lastEvent;
  // A final failed match is visible during the reveal, but the card is now in
  // a hand. Never carry its face into subsequent public replay snapshots.
  if (e && (e.forced || e.type==='pickup' || e.type==='blind' && !e.success ||
      e.type==='follow' && e.matched===false && !e.hidden)) delete g.trail;
  else if (!g.draw.length && e && !e.hidden && ['play','blind','follow'].includes(e.type)) {
    const trail=g.trail || [];
    const last=trail.findLastIndex(x=>x.played);
    const played=e.type==='play' || !!e.success || !!e.matched;
    g.trail=played && last>=0 && trail[last].event.pi!==e.pi ? trail.slice(last) : trail;
    g.trail.push({version:prev+1,played,event:e});
  }
  if (g.phase === 'over') {
    Object.assign(g, T.finalResult(g));
    // A failed result or projection rolls the entire final move back.
    const saved = await db.rpc('shed_finish_game', {
      p_code: code, p_prev: prev, p_state: g, p_views: g.seats.map((_, i) => T.projectView(g, i))
    });
    if (saved.error) throw new Error('Could not save game result');
    return saved.data === true;
  }
  const version = prev + 1;
  const up = await db.from('shed_games').update({ state: g, version, updated_at: new Date().toISOString() }).eq('code', code).eq('version', prev).select('code');
  if (!up.data || !up.data.length) return false;
  await db.from('shed_views').upsert(g.seats.map((id, i) => ({ code, user_id: id, view: T.projectView(g, i), version })));
  return true;
}

// Tell people's phones something happened (game started, rematch). `ctx.notify` is supplied by the edge function when push is
// set up; without it this does nothing. Never blocks or fails the request.
async function tell(db, ctx, uids, msg) {
  if (!ctx || !ctx.notify || !uids.length) return;
  try {
    const rows = (await db.from('shed_push').select('token,user_id').in('user_id', uids)).data || [];
    if (rows.length) await ctx.notify(rows.map(r => r.token), msg);
  } catch (e) { /* a push failure never breaks the game */ }
}

// Oldest client the server will play with. Clients send `v` (Online.PROTO). When a rule or the protocol changes in a way
// an older app would get wrong, bump PROTO in src/online.js and this to match: older apps are then asked to update instead
// of offering moves the server refuses. Clients from before the check send nothing and count as 1 (6 Dec).
const MIN_PROTO = 1;

async function handle(db, uid, b, ip, ctx) {
  b = b || {};
  // both limits checked at once: one database round trip instead of two on every request (6 Dec, online speed)
  const [userOver, ipOver] = await Promise.all([over(db, 'u:' + uid, LIMITS.user), ip ? over(db, 'ip:' + ip, LIMITS.ip) : false]);
  if (userOver) return reply({ error: 'Slow down a little' }, 429);
  if (ipOver) return reply({ error: 'Too many requests from this network' }, 429);
  if (b.op !== 'delete_me' && (b.v == null ? 1 : Number(b.v) || 0) < MIN_PROTO) return reply({ error: 'A new version of Shiphead is out. Update the app, or refresh the page, to keep playing online.', update: true }, 426);
  if (b.op === 'apple_grant') {
    if (!ctx?.account || await over(db, 'apple:' + uid, [6, 60])) return reply({ok:false}, 429);
    return reply(await ctx.account());
  }
  // Delete my account and everything that is mine (App Store 5.1.1(v)). Works with or without a name.
  // Any game I am still in is ended for the others first, so nobody is left waiting on a seat that no longer exists.
  if (b.op === 'delete_me') {
    if (b.confirm !== 'DELETE') return reply({ error: 'Confirm first' }, 400);
    const grant = ctx?.account ? await ctx.account() : {};
    if (grant.retry) return reply({ok:false, apple:'retry'}, 409);
    const seats = await db.from('shed_seats').select('code').eq('user_id', uid);
    if (seats.error) return reply({ok:false}, 500);
    const seated = seats.data || [];
    if (seated.length && (await db.from('shed_tables').update({status:'over'}).in('code', seated.map(s => s.code)).eq('status','playing')).error)
      return reply({ok:false}, 500);
    if ((await db.from('shed_tables').delete().eq('host', uid).eq('status', 'lobby')).error) return reply({ok:false}, 500);
    const del = await db.auth.admin.deleteUser(uid);
    if (del && del.error) return reply({ error: 'Could not delete, try again' }, 500);
    return reply({ ok: true, ...grant });
  }
  if (b.op === 'friends') {
    let action = b.action;
    const peer = b.peer || null;
    if (!['sync','list','hide','show','request','cancel_request','remove','accept','invite','cancel_invite','decline','open','away','look','stop','match'].includes(action) ||
        (peer && !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(peer)))
      return reply({ error: 'Invalid friend request' }, 400);
    if (action === 'cancel_request') {
      if (!peer || typeof peer !== 'string') return reply({error:'Invalid friend request'},400);
      const [a,bId] = [uid,peer.toLowerCase()].sort();
      // Recheck ownership and pending status in the delete, even if acceptance just won the race.
      const {error} = await db.from('shed_friends').delete().eq('a',a).eq('b',bId).eq('sender',uid).eq('accepted',false);
      if (error) return reply({error:'Cannot cancel request. Try again.'},503);
      action = 'sync';
    }
    if (action === 'invite' && (!peer || typeof peer !== 'string' || !/^[A-Z0-9]{5}$/.test(b.code)))
      return reply({error:'Invalid invitation'},400);
    if (action === 'invite' && await over(db,'invite:'+uid,[24,300]))
      return reply({error:'Too many invitations. Try again later.'},429);
    if (action === 'request' && await over(db, 'friends:' + uid, [15, 3600]))
      return reply({ error: 'Too many friend requests. Try again later.' }, 429);
    const { data, error } = await db.rpc('shed_social', {
      p_uid: uid, p_action: action, p_peer: peer, p_code: String(b.code || '').slice(0, 5), p_available: b.available === true,
    });
    if (error || !data) return reply({ error: 'Friends unavailable. Try again shortly.' }, 503);
    if (action === 'invite' && data.issued && !data.error && data.items?.some(x => x.id === peer && x.sentCode === b.code)) {
      await tell(db,ctx,[peer],{ title:'Shiphead invitation', body:(data.hostName || 'Your friend') + ' invited you to play. Tap to view the table.',
        code:b.code, invite:true, expires:Math.floor(Date.now()/1000)+300 });
    }
    if (action === 'open' && !data.items?.some(x => x.id === peer && x.invite === b.code))
      return reply({ error: 'This invite is no longer available.' }, 409);
    return reply(data, data.error ? 409 : 200);
  }
  if (b.name !== undefined) {
    const nc = Names.check(cleanName(b.name));
    if (!nc.ok) return reply({ error: nc.error }, 400);
    const name = nc.name;
    const { error } = await db.from('shed_profiles').upsert({ id: uid, name, avatar: String(b.avatar || '🦊').slice(0, 4) });
    if (error) return reply({ error: error.message }, 400);
  }
  // What an invite link shows before you sit down: whose table, how full, the rules. Needs no name yet.
  if (b.op === 'peek') {
    const code = String(b.code || '').toUpperCase().trim();
    const t = (await db.from('shed_tables').select('host,status,rules,max_players').eq('code', code).maybeSingle()).data;
    if (!t) return reply({ error: 'No table with that code' }, 404);
    const seats = (await db.from('shed_seats').select('user_id').eq('code', code)).data || [];
    const host = (await db.from('shed_profiles').select('name').eq('id', t.host).maybeSingle()).data;
    return reply({ host: host ? host.name : 'A friend', seated: seats.length, max: t.max_players, status: t.status, rules: t.rules, mine: seats.some(x => x.user_id === uid) });
  }
  // Head to head against the people I have played online, worked out from the results table so every phone shows the same
  // score. For each opponent: games together, my wins (I finished ahead), losses, and Rock Bottom both ways (last place).
  if (b.op === 'h2h') {
    const others = [...new Set((Array.isArray(b.with) ? b.with : []).map(String))].filter(x => x && x !== uid && /^[\w-]{1,64}$/.test(x)).slice(0, 20);
    const out = {};
    if (!others.length) return reply({ ok: true, h2h: out });
    // Keyset pagination on the unique table code keeps all seasons of a rivalry.
    // Never publish a partial score when either half of a page fails.
    let after;
    for (;;) {
      let query = db.from('shed_results').select('code,place,players').eq('user_id', uid).order('code').limit(H2H_PAGE);
      if (after != null) query = query.gt('code', after);
      const mine = await query;
      if (mine.error) return reply({ error: 'Could not read results' }, 503);
      if (!mine.data.length) break;
      const me = new Map(mine.data.map(r => [r.code, r]));
      const page = await db.from('shed_results').select('code,user_id,place').in('user_id', others).in('code', [...me.keys()]);
      if (page.error) return reply({ error: 'Could not read results' }, 503);
      for (const r of page.data) {
        const m = me.get(r.code);
        if (!m) continue;
        const h = out[r.user_id] = out[r.user_id] || { n: 0, w: 0, l: 0, meRb: 0, theyRb: 0 };
        h.n++;
        if (m.place < r.place) h.w++; else h.l++;
        if (m.place === m.players) h.meRb++;
        if (r.place === m.players) h.theyRb++;
      }
      if (mine.data.length < H2H_PAGE) break;
      after = mine.data[mine.data.length - 1].code;
    }
    // Only reveal current display names for opponents with a shared result.
    const ids = Object.keys(out);
    if (ids.length) {
      const profiles = await db.from('shed_profiles').select('id,name').in('id', ids);
      for (const p of profiles.data || []) if (p.name && out[p.id]) out[p.id].name = p.name;
    }
    return reply({ ok: true, h2h: out });
  }
  // Save your progress (6 Dec): the phone's profiles, records, streaks and achievements, kept with the account so they
  // come back on a new phone once the player signs in with their email. Only the server reads or writes this table.
  if (b.op === 'save_put') {
    const data = b.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return reply({ error: 'Nothing to save' }, 400);
    if (JSON.stringify(data).length > SAVE_MAX) return reply({ error: 'Save too large' }, 400);
    const backup = SaveFields.portable(data);
    if (!backup['ms.profiles']) return reply({ error: 'Missing game profile' }, 400);
    // New clients send the revision they actually restored. A new device may
    // insert an empty account, but must not overwrite a concurrent first save.
    if (b.expected != null && (typeof b.expected !== 'string' || !Number.isFinite(Date.parse(b.expected)) ||
      Date.parse(b.expected) > Date.now() + 60000)) return reply({ error: 'Invalid save revision' }, 400);
    const at = new Date(Math.max(Date.now(), (Date.parse(b.expected) || 0) + 1)).toISOString();
    const row = { user_id: uid, data: backup, updated_at: at };
    const table = db.from('shed_saves');
    const result = b.expected === undefined ? await table.upsert(row) : b.expected === null ?
      await table.insert(row) : await table.update(row).eq('user_id', uid).eq('updated_at', b.expected).select('updated_at');
    if (result.error?.code === '23505' || (!result.error && b.expected && !result.data?.length))
      return reply({ error: 'Another device changed your record' }, 409);
    if (result.error) return reply({ error: 'Could not save, try again' }, 500);
    return reply({ ok: true, at });
  }
  if (b.op === 'save_get') {
    const { data: r, error } = await db.from('shed_saves').select('data,updated_at').eq('user_id', uid).maybeSingle();
    if (error) return reply({ error: 'Could not load saved progress' }, 503);
    return reply({ ok: true, save: r ? SaveFields.portable(r.data) : null, at: r ? r.updated_at : null });
  }
  // Marketing emails only with a clear yes (PECR): the choice, when, and the exact words the player saw, kept as the record.
  if (b.op === 'marketing') {
    const row = { user_id: uid, marketing: b.on === true, wording: String(b.wording || '').slice(0, 300), changed_at: new Date().toISOString() };
    const { error } = await db.from('shed_consents').upsert(row);
    if (error) return reply({ error: 'Could not save, try again' }, 500);
    return reply({ ok: true, marketing: row.marketing });
  }
  const prof = await db.from('shed_profiles').select('id,name').eq('id', uid).maybeSingle();
  if (!prof.data) return reply({ error: 'Pick a name first' }, 400);
  if (b.op === 'profile') return reply({ ok: true });

  if (b.op === 'alerts62') {
    const table = db.from('shed_alerts62');
    if (b.save === true) {
      const {deal,rivals,crew,zone} = b;
      if (![deal,rivals,crew].every(v=>typeof v==='boolean') ||
          typeof zone!=='string' || !/^(UTC|[A-Za-z_]+(?:\/[A-Za-z_0-9+-]+){1,2})$/.test(zone) || zone.length>80)
        return reply({error:'Invalid alert settings'},400);
      try { new Intl.DateTimeFormat('en',{timeZone:zone}); }
      catch { return reply({error:'Invalid time zone'},400); }
      const {error}=await table.upsert({player:uid,deal,rivals,crew,zone,changed_at:new Date().toISOString()},{onConflict:'player'});
      if(error) return reply({error:'Could not save reminders'},503);
      return reply({ok:true});
    }
    const {data,error}=await table.select('deal,rivals,crew').eq('player',uid).maybeSingle();
    if(error) return reply({error:'Could not load reminders'},503);
    return reply({ok:true,deal:!!data?.deal,rivals:!!data?.rivals,crew:!!data?.crew});
  }

  // Register this device for notifications. A token moves to whoever registered it last.
  if (b.op === 'push_token') {
    const token = String(b.token || '');
    if (!/^[A-Za-z0-9:_-]{20,300}$/.test(token)) return reply({ error: 'Bad token' }, 400);
    const registration = await db.from('shed_push').upsert({ token, user_id: uid, platform: b.platform === 'android' ? 'android' : 'ios', updated_at: new Date().toISOString() });
    if (registration.error) return reply({error:'Registration unavailable'},503);
    return reply({ ok: true });
  }

  // Block or unblock a player: their reactions are hidden from me and they can't sit at tables I host.
  // Report a player for their name or behaviour at a table. Both are checked here (App Store 1.2).
  if (b.op === 'block' || b.op === 'unblock' || b.op === 'report') {
    const who = String(b.user || '');
    if (!/^[\w-]{1,64}$/.test(who) || who === uid) return reply({ error: 'Pick a player' }, 400);
    const target = (await db.from('shed_profiles').select('id,name').eq('id', who).maybeSingle()).data;
    if (!target) return reply({ error: 'That player has gone' }, 404);
    if (b.op === 'unblock') { await db.from('shed_blocks').delete().eq('blocker', uid).eq('blocked', who); return reply({ ok: true }); }
    if (b.op === 'block') { await db.from('shed_blocks').upsert({ blocker: uid, blocked: who }); return reply({ ok: true }); }
    if (!REPORT_REASONS.includes(b.reason)) return reply({ error: 'Pick a reason' }, 400);
    if (await over(db, 'r:' + uid, LIMITS.report)) return reply({ error: 'Thanks, we have your reports. Try again later' }, 429);
    const ins = await db.from('shed_reports').insert({ reporter: uid, target: who, code: String(b.code || '').toUpperCase().slice(0, 8) || null, reason: b.reason, name_seen: target.name });
    if (ins.error) return reply({ error: 'Could not send, try again' }, 500);
    if (b.block) await db.from('shed_blocks').upsert({ blocker: uid, blocked: who });
    return reply({ ok: true });
  }

  if (b.op === 'create') {
    if (await over(db, 'c:' + uid, LIMITS.create)) return reply({ error: 'That is a lot of new tables, try again later' }, 429);
    const oc = await openCounts(db, uid);
    if (oc.hosting >= MAX_HOSTING) return reply({ error: 'You already have ' + MAX_HOSTING + ' tables open. Finish or leave one first' }, 409);
    if (oc.seated >= MAX_SEATED) return reply({ error: 'You are at too many tables. Finish or leave one first' }, 409);
    let opts;
    try { opts = T.cleanRules(b.rules); } catch (e) { return reply({ error: 'Those rules clash: ' + e.message }, 400); }
    const max = Math.min(5, Math.max(2, b.max | 0 || 5));
    for (let i = 0; i < 8; i++) {
      const code = newCode();
      const ins = await db.from('shed_tables').insert({ code, host: uid, rules: opts, max_players: max });
      if (ins.error) { if (ins.error.code === '23505') continue; return reply({ error: ins.error.message }, 400); }
      await db.from('shed_seats').insert({ code, user_id: uid, seat: 0 });
      return reply({ ok: true, code });
    }
    return reply({ error: 'Try again' }, 500);
  }

  const code = String(b.code || '').toUpperCase().trim();
  // the table, its seats and, for a move, the game itself in one parallel round trip (6 Dec, online speed)
  const [tb, seatsQ, gamePre] = await Promise.all([
    db.from('shed_tables').select('*').eq('code', code).maybeSingle(),
    db.from('shed_seats').select('user_id,seat').eq('code', code).order('seat'),
    b.op === 'act' ? db.from('shed_games').select('state,version').eq('code', code).maybeSingle() : null,
  ]);
  if (!tb.data) return reply({ error: 'No table with that code' }, 404);
  const table = tb.data;
  const seats = seatsQ.data || [];

  if (b.op === 'join' && table.rules?.jokers && !(b.v>=2)) return reply({error:'Update Shiphead to join a Joker table.',update:true},426);
  if (b.op === 'join') {
    if (seats.some(s => s.user_id === uid)) return reply({ ok: true, code });
    if (table.status !== 'lobby') return reply({ error: 'That game has already started' }, 409);
    if (table.vote?.change?.value === 'extreme' && !(b.v>=2)) return reply({error:'Update Shiphead to join a Joker table.',update:true},426);
    if (await over(db, 'j:' + uid, LIMITS.join)) return reply({ error: 'Too many tables joined, try again later' }, 429);
    if (table.host && (await db.from('shed_blocks').select('blocker').eq('blocker', table.host).eq('blocked', uid)).data.length) return reply({ error: "You can't join that table" }, 403);
    if ((await openCounts(db, uid)).seated >= MAX_SEATED) return reply({ error: 'You are at too many tables. Finish or leave one first' }, 409);
    if (seats.length >= table.max_players) return reply({ error: 'That table is full' }, 409);
    const next = seats.reduce((m, s) => Math.max(m, s.seat), -1) + 1;
    const ins = await db.from('shed_seats').insert({ code, user_id: uid, seat: next });
    if (ins.error) return reply({ error: 'Someone joined at the same moment, try again' }, 409);
    return reply({ ok: true, code });
  }

  if (b.op === 'propose' || b.op === 'vote' || b.op === 'cancel' || b.op === 'tick') {
    if (table.status !== 'lobby') return reply({ error: 'The game has started' }, 409);
    if (!seats.some(x => x.user_id === uid)) return reply({ error: 'You are not at this table' }, 403);
    let action = null;
    if (b.op === 'propose') {
      if (!b.change || typeof b.change !== 'object' || Array.isArray(b.change)) return reply({ error: 'Not a change' }, 400);
      if (b.change.type !== 'format' && ['classic','extreme'].includes(table.rules.format)) return reply({error:'Choose House Rules to change the rules.'},400);
      if (b.change.type === 'format' && b.change.value === 'extreme' && !(b.v>=2)) return reply({error:'Update Shiphead to play Extreme.',update:true},426);
      action = { type: 'propose', change: b.change.type==='format' ? {type:'format',value:b.change.value} : b.change };
    } else if (b.op === 'vote') {
      if (table.vote?.change?.value === 'extreme' && b.choice==='yes' && !(b.v>=2)) return reply({error:'Update Shiphead to play Extreme.',update:true},426);
      if (b.choice !== 'yes' && b.choice !== 'no') return reply({ error: 'Vote yes or no' }, 400);
      action = { type: 'vote', choice: b.choice };
    } else if (b.op === 'cancel') action = { type: 'cancel' };
    const r = await roomAct(db, table, seats, uid, action);
    return reply(r.body, r.status);
  }

  // A quick reaction at the table. Only the fixed list, one per player every GAP_MS, only by someone seated.
  // Readers get them straight from shed_chat, where the read policy already hides anyone they have blocked.
  if (b.op === 'react') {
    if (!seats.some(x => x.user_id === uid)) return reply({ error: 'You are not at this table' }, 403);
    if (!Reactions.allowed(b.text)) return reply({ error: 'Pick one of the reactions' }, 400);
    const last = await db.from('shed_chat').select('created_at').eq('code', code).eq('user_id', uid).order('id', { ascending: false }).limit(1);
    const at = last.data && last.data[0] && Date.parse(last.data[0].created_at);
    if (at && Date.now() - at < Reactions.GAP_MS) return reply({ error: 'Slow down' }, 429);
    const ins = await db.from('shed_chat').insert({ code, user_id: uid, body: b.text });
    if (ins.error) return reply({ error: ins.error.message }, 400);
    return reply({ ok: true });
  }

  // Rematch: once a game is over, the first player to ask opens a new table with the same rules and the old one points to it.
  // Anyone else who asks is seated at that same new table, so a rematch is one tap for everybody.
  if (b.op === 'rematch') {
    if (table.status !== 'over') return reply({ error: 'The game is still going' }, 409);
    if (!seats.some(x => x.user_id === uid)) return reply({ error: 'You are not at this table' }, 403);
    const sitAt = async next => {
      const ns = (await db.from('shed_seats').select('user_id,seat').eq('code', next)).data || [];
      if (ns.some(s => s.user_id === uid)) return reply({ ok: true, code: next, made: false });
      const nt = (await db.from('shed_tables').select('status,max_players').eq('code', next).maybeSingle()).data;
      if (!nt || nt.status !== 'lobby') return reply({ error: 'That rematch has already started' }, 409);
      if (ns.length >= nt.max_players) return reply({ error: 'That table is full' }, 409);
      const ins = await db.from('shed_seats').insert({ code: next, user_id: uid, seat: ns.reduce((m, s) => Math.max(m, s.seat), -1) + 1 });
      return ins.error ? reply({ error: 'Someone joined at the same moment, try again' }, 409) : reply({ ok: true, code: next, made: false });
    };
    if (table.next_code) return sitAt(table.next_code);
    if (await over(db, 'c:' + uid, LIMITS.create)) return reply({ error: 'That is a lot of new tables, try again later' }, 429);
    for (let i = 0; i < 8; i++) {
      const code2 = newCode();
      // Copy the validated table rules intact. House presets omit the format and Jokers.
      const ins = await db.from('shed_tables').insert({ code: code2, host: uid, rules: table.rules, max_players: table.max_players });
      if (ins.error) { if (ins.error.code === '23505') continue; return reply({ error: ins.error.message }, 400); }
      await db.from('shed_seats').insert({ code: code2, user_id: uid, seat: 0 });
      // the computer players come along to the rematch
      const botSet = new Set(((await db.from('shed_profiles').select('id').eq('bot', true)).data || []).map(x => x.id));
      let k = 1;
      for (const s of seats) if (botSet.has(s.user_id)) await db.from('shed_seats').insert({ code: code2, user_id: s.user_id, seat: k++ });
      // only one rematch per table: if someone else got there first, drop mine and sit at theirs
      const up = await db.from('shed_tables').update({ next_code: code2 }).eq('code', code).is('next_code', null).select('code');
      if (up.data && up.data.length) {
        await tell(db, ctx, seats.map(x => x.user_id).filter(id => id !== uid), { title: 'Rematch?', body: prof.data.name + ' wants a rematch. Tap to sit down', code: code2 });
        return reply({ ok: true, code: code2, made: true });
      }
      await db.from('shed_tables').delete().eq('code', code2);
      const again = (await db.from('shed_tables').select('next_code').eq('code', code).maybeSingle()).data;
      return again && again.next_code ? sitAt(again.next_code) : reply({ error: 'Try again' }, 409);
    }
    return reply({ error: 'Try again' }, 500);
  }

  if (b.op === 'leave') {
    if (table.status !== 'lobby') return reply({ error: 'Game in progress' }, 409);
    if (table.host === uid) await db.from('shed_tables').delete().eq('code', code);
    else {
      if (table.vote) await roomAct(db, table, seats, uid, { type: 'leave' });
      await db.from('shed_seats').delete().eq('code', code).eq('user_id', uid);
    }
    return reply({ ok: true });
  }

  if (b.op === 'start') {
    if (table.host !== uid) return reply({ error: 'Only the host can start' }, 403);
    if (table.status !== 'lobby') return reply({ error: 'Already started' }, 409);
    if (seats.length < 2) return reply({ error: 'Need at least 2 players' }, 409);
    let startTable = table;
    if (table.vote) {
      const r = await roomAct(db, table, seats, uid, null);
      if (r.status !== 200) return reply(r.body, r.status);
      startTable = r.table;
      if (startTable.vote) return reply({ error: 'Finish the vote first' }, 409);
    }
    const ids = seats.map(s => s.user_id);
    const pr = await db.from('shed_profiles').select('id,name,bot').in('id', ids);
    const nameOf = Object.fromEntries((pr.data || []).map(p => [p.id, p.name]));
    const botIds = new Set((pr.data || []).filter(p => p.bot).map(p => p.id));
    if (ids.filter(id => !botIds.has(id)).length < 1) return reply({ error: 'Need at least one person' }, 409);
    const rules = Shed.makeRuleset(startTable.rules);
    const g = T.createTable({ rules, seed: (Math.random() * 2 ** 31) | 0, players: ids.map(id => ({ id, name: nameOf[id] || 'Player', bot: botIds.has(id) })) });
    const up = await db.from('shed_tables').update({ status: 'playing' }).eq('code', code).eq('status', 'lobby').eq('rev', startTable.rev || 0).select('code');
    if (!up.data || !up.data.length) return reply({ error: 'Already started' }, 409);
    await db.from('shed_games').upsert({ code, state: g, version: 1 });
    await db.from('shed_views').upsert(ids.map(id => ({ code, user_id: id, view: T.projectView(g, T.seatOf(g, id)), version: 1 })));
    await tell(db, ctx, ids.filter(id => id !== uid), { title: 'Shiphead', body: (nameOf[uid] || 'Your host') + ' has dealt. Your cards are waiting', code });
    return reply({ ok: true });
  }

  if (b.op === 'act') {
    if (table.status !== 'playing') return reply({ error: 'Game is not running' }, 409);
    let gr = gamePre;
    if (!gr || !gr.data) return reply({ error: 'No game' }, 404);
    let g = gr.data.state;
    if (g.revealUntil > Date.now()) return reply({error:'Final card turning'},409);
    const me = T.seatOf(g, uid);
    if (b.version != null && b.version !== gr.data.version) return reply({ error: 'The table changed. Choose again' }, 409);
    const prior = b.action && b.action.previous;
    if (prior && (g.lastEvent?.type !== 'play' || g.lastEvent.pi !== me ||
      JSON.stringify(prior) !== JSON.stringify(g.lastEvent.cards.map(c => c.id)))) {
      return reply({ error: 'The table changed. Choose again' }, 409);
    }
    const finalFlip = ['blind','race'].includes(b.action?.type) && T.finalFlipOn(g,me,b.action.id);
    // Build 34 can show only Pick up when its only legal move is a newly allowed Joker.
    // Check that request with its old rules, never persist them or change a blind flip.
    const rules = g.rules;
    if (b.v === 2 && b.action?.type === 'pickup' && rules.ranks.Joker)
      g.rules = { ...rules, players:g.players.length, legacyJokerPickup:true };
    const r = T.applyAction(g, uid, b.action);
    g.rules = rules;
    if (!r.ok) return reply({ error: r.err || 'Not allowed' }, 400);
    if (finalFlip && g.phase==='play' && b.v>=2) g.revealUntil=Date.now()+(db.revealMs ?? 3000);
    if (g.hold) delete g.hold;
    if (!await saveGame(db, code, g, gr.data.version)) return reply({ error: 'Out of date, try again' }, 409);
    // Return only the caller's projection, including any cards drawn in this move.
    return reply(b.version == null ? { ok: true } : { ok: true, version: gr.data.version + 1, view: T.projectView(g, me) });
  }

  // Someone at the table says "it's been a while": if the computer's seat is up, it moves (one move per nudge, so every
  // move gets its own version and animation); if a person has been idle too long, the computer plays their go, and after
  // a few of those takes their seat. Any seated player may nudge; two at once are settled by the version check.
  if (b.op === 'nudge') {
    if (table.status !== 'playing') return reply({ ok: true, moved: false });
    if (!seats.some(x => x.user_id === uid)) return reply({ error: 'You are not at this table' }, 403);
    const gr = await db.from('shed_games').select('state,version,updated_at').eq('code', code).maybeSingle();
    if (!gr.data) return reply({ error: 'No game' }, 404);
    if (b.version != null && b.version !== gr.data.version) return reply({ ok: true, moved: false });
    const g = gr.data.state, a = T.actor(g);
    if (g.revealUntil>Date.now()) return reply({ok:true,moved:false});
    if (a == null) return reply({ ok: true, moved: false });
    const idle = Date.now() - Date.parse(gr.data.updated_at || 0);
    if (T.isBot(g, a)) {
      const gap = db.botGap != null ? db.botGap : BOT_GAP_MS; // tests run the computer faster
      if (idle < gap) return reply({ ok: true, moved: false, wait: gap - idle });
    } else {
      if (idle < IDLE_MS) return reply({ ok: true, moved: false, wait: IDLE_MS - idle });
      g.timeouts = g.timeouts || {};
      g.timeouts[a] = (g.timeouts[a] || 0) + 1;
      if (g.timeouts[a] >= IDLE_STRIKES && !(g.left || []).includes(a)) (g.left = g.left || []).push(a);
    }
    const finalFlip = T.finalFlipOn(g,a,g.players[a].down[0]?.id);
    T.cpuMove(g, a);
    if(finalFlip && g.phase==='play') g.revealUntil=Date.now()+(db.revealMs ?? 3000);
    if (!await saveGame(db, code, g, gr.data.version)) return reply({ ok: true, moved: false });
    return reply({ ok: true, moved: true });
  }

  // I leave a running game: the computer plays my seat from here and I finish last.
  if (b.op === 'leave_game') {
    if (table.status !== 'playing') return reply({ error: 'Game is not running' }, 409);
    const gr = await db.from('shed_games').select('state,version').eq('code', code).maybeSingle();
    if (!gr.data) return reply({ error: 'No game' }, 404);
    const g = gr.data.state, pi = T.seatOf(g, uid);
    if (pi < 0) return reply({ error: 'You are not at this table' }, 403);
    if (g.players[pi].out || (g.left || []).includes(pi)) return reply({ ok: true });
    (g.left = g.left || []).push(pi);
    // nobody left to play against: the game ends here
    const people = g.players.filter((p, i) => !p.out && !T.isBot(g, i));
    if (!people.length) {
      const order = g.players.map((p, i) => i).filter(i => !g.players[i].out);
      for (const i of order) { g.players[i].out = true; g.finished.push(i); }
      g.loser = T.places(g)[g.players.length - 1];
      g.phase = 'over';
    }
    if (!await saveGame(db, code, g, gr.data.version)) return reply({ error: 'Out of date, try again' }, 409);
    return reply({ ok: true });
  }

  // The host adds or removes a computer player in the waiting room.
  if (b.op === 'add_bot' || b.op === 'remove_bot') {
    if (table.host !== uid) return reply({ error: 'Only the host can do that' }, 403);
    if (table.status !== 'lobby') return reply({ error: 'The game has started' }, 409);
    const all = await bots(db);
    if (b.op === 'remove_bot') {
      if (!all.some(x => x.id === b.user)) return reply({ error: 'Not a computer player' }, 400);
      await db.from('shed_seats').delete().eq('code', code).eq('user_id', b.user);
      return reply({ ok: true });
    }
    if (seats.length >= table.max_players) return reply({ error: 'That table is full' }, 409);
    const free = all.find(x => !seats.some(s => s.user_id === x.id));
    if (!free) return reply({ error: 'No computer players free' }, 409);
    const ins = await db.from('shed_seats').insert({ code, user_id: free.id, seat: seats.reduce((m, s) => Math.max(m, s.seat), -1) + 1 });
    if (ins.error) return reply({ error: 'Try again' }, 409);
    return reply({ ok: true, user: free.id, name: free.name });
  }
  return reply({ error: 'Unknown request' }, 400);
}

module.exports = { handle, cleanName, BOT_NAMES, IDLE_MS, BOT_GAP_MS, REPORT_REASONS, LIMITS, MAX_HOSTING, MAX_SEATED, MIN_PROTO };
