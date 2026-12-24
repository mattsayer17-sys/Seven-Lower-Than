// Edge function entry. Built into one file by tools/build-fn.js together with the engine, so what runs online is what runs solo.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import handler from './handler.js';
import accounts from './apple-account.js';
import * as jose from 'npm:jose@6.3.1';

let apple;
async function accountAction(db, uid, token, body) {
  apple ||= accounts.appleService({env: name => Deno.env.get(name), jose});
  return accounts.accountAction(db, uid, token, body, apple);
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

// ---------- Apple push (APNs), only when the four secrets are set ----------
// APNS_KEY: the .p8 key text; APNS_KEY_ID; APNS_TEAM_ID; APNS_TOPIC: the bundle id (com.playshiphead.app).
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
let apnsJwt = null, apnsAt = 0, apnsKey = null;
async function apnsToken() {
  if (apnsJwt && Date.now() - apnsAt < 50 * 60 * 1000) return apnsJwt; // Apple wants a new token at most hourly, at least every 20 min apart
  if (!apnsKey) {
    const pem = Deno.env.get('APNS_KEY').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
    apnsKey = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  }
  const enc = o => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const head = enc({ alg: 'ES256', kid: Deno.env.get('APNS_KEY_ID') }) + '.' + enc({ iss: Deno.env.get('APNS_TEAM_ID'), iat: Math.floor(Date.now() / 1000) });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, apnsKey, new TextEncoder().encode(head));
  apnsJwt = head + '.' + b64url(sig);
  apnsAt = Date.now();
  return apnsJwt;
}
const pushReady = () => ['APNS_KEY', 'APNS_KEY_ID', 'APNS_TEAM_ID', 'APNS_TOPIC'].every(k => Deno.env.get(k));
function makeNotify(db) {
  if (!pushReady()) return null;
  return async (tokens, msg) => {
    const jwt = await apnsToken();
    const host = Deno.env.get('APNS_SANDBOX') ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
    const body = JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' }, code: msg.code, invite:msg.invite, expires:msg.expires });
    const dead = [];
    await Promise.all(tokens.map(async t => {
      const r = await fetch('https://' + host + '/3/device/' + t, { method: 'POST', body, headers: { authorization: 'bearer ' + jwt, 'apns-topic': Deno.env.get('APNS_TOPIC'), 'apns-push-type': 'alert', 'apns-priority': '10', ...(msg.reminder ? {'apns-expiration':'0','apns-collapse-id':'daily-reminder'} : {}), ...(msg.expires ? {'apns-expiration':String(msg.expires), 'apns-collapse-id':'invite-'+msg.code} : {}) } });
      if (r.status === 410 || (r.status === 400 && (await r.json()).reason === 'BadDeviceToken')) dead.push(t); // uninstalled or bad token
    }));
    if (dead.length) await db.from('shed_push').delete().in('token', dead);
  };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const url = Deno.env.get('SUPABASE_URL'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
    const token = /^Bearer (\S+)$/i.exec(req.headers.get('Authorization') || '')?.[1];
    if (!token) return json({ error: 'Please sign in' }, 401);
    // Keep verify_jwt enabled at the gateway. Independently verify the
    // caller before using the server-only database client for any action.
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    if (new URL(req.url).searchParams.get('job')==='reminders62') {
      const ticket=req.headers.get('x-shed-ticket');
      if (!ticket || !/^[0-9a-f-]{36}$/.test(ticket)) return json({error:'Forbidden'},403);
      const tick=await db.from('shed_ticks62').delete().eq('ticket',ticket)
        .gt('expires',new Date().toISOString()).select('ticket').maybeSingle();
      if (!tick.data) return json({error:'Forbidden'},403);
      const send=makeNotify(db);
      if (!send) return json({error:'Push unavailable'},503);
      const {data:batch,error}=await db.rpc('shed_claim62');
      if(error) return json({error:'Reminder queue unavailable'},503);
      const copy={
        rival:'A friend beat your Daily Deal score. See how you compare.',
        sunday:'Sunday final. Challenge your crew before the weekly reset.',
        drop:'You slipped down the weekly crew standings. Time for a comeback?',
        streak:'You played yesterday. Keep your Daily Deal streak going.',
        deal:'Your Daily Deal is waiting. Can you beat the table?'
      };
      const attempts=await Promise.allSettled(batch.map(({device,kind})=>
        send([device],{title:'Shiphead',body:copy[kind],reminder:true})));
      return json({attempted:attempts.length});
    }
    const { data, error } = await db.auth.getClaims(token);
    const claims = data?.claims;
    if (error || !claims?.sub || claims.role !== 'authenticated' || claims.iss !== url + '/auth/v1') {
      return json({ error: 'Please sign in' }, 401);
    }
    const user = { id: claims.sub };
    let b;
    try {
      // Bound streamed requests too, including those without a Content-Length.
      let bytes = 0, text = '';
      const decoder = new TextDecoder();
      for await (const chunk of req.body) {
        bytes += chunk.byteLength;
        if (bytes > 1024 * 1024) return json({ error: 'Request too large' }, 413);
        text += decoder.decode(chunk, { stream: true });
      }
      b = JSON.parse(text + decoder.decode());
      if (!b || typeof b !== 'object' || Array.isArray(b)) throw new Error();
    } catch { return json({ error: 'Bad request' }, 400); }
    // first address in x-forwarded-for is the caller as seen by Supabase's edge
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim().slice(0, 64);
    const r = await handler.handle(db, user.id, b, ip, {
      notify: makeNotify(db), account: () => accountAction(db, user.id, token, b)
    });
    return json(r.body, r.status);
  } catch (e) {
    return json({ error: 'Server error' }, 500);
  }
});
