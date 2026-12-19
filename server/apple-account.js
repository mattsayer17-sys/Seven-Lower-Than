'use strict';

// Only Apple refresh tokens cross this boundary. Never persist them in the
// app, a game save or logs. The separate server encryption key is stable
// across Apple signing-key rotations. AAD binds each grant to its owner.
const client = 'com.playshiphead.web';
const issuer = 'https://appleid.apple.com';
const bytes = s => new TextEncoder().encode(s);
const encode = b => btoa(String.fromCharCode(...new Uint8Array(b)));
const decode = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

function appleService({ env, jose, request = fetch }) {
  const jwks = jose.createRemoteJWKSet(new URL(issuer + '/auth/keys'));
  async function secret() {
    const key = await jose.importPKCS8(env('SHIPHEAD_APPLE_KEY').replace(/\\n/g,'\n'), 'ES256');
    return new jose.SignJWT({}).setProtectedHeader({alg:'ES256',kid:env('SHIPHEAD_APPLE_KEY_ID')})
      .setIssuer(env('SHIPHEAD_APPLE_TEAM_ID')).setAudience(issuer).setSubject(client)
      .setIssuedAt().setExpirationTime('5m').sign(key);
  }
  const key = () => crypto.subtle.importKey('raw', decode(env('SHIPHEAD_GRANT_KEY')), 'AES-GCM', false, ['encrypt','decrypt']);
  async function apple(path, params) {
    const body = new URLSearchParams({client_id:client, client_secret:await secret(), ...params});
    return request(issuer + '/auth/' + path, {method:'POST', body, redirect:'error', signal:AbortSignal.timeout(8000)});
  }
  return {
    async seal(uid, sub, refresh) {
      if (!sub || typeof refresh !== 'string' || !refresh || refresh.length > 6000) throw Error('Invalid grant');
      const response = await apple('token', {grant_type:'refresh_token',refresh_token:refresh});
      if (!response.ok) throw Error('Apple validation unavailable');
      const data = await response.json();
      const {payload} = await jose.jwtVerify(data.id_token, jwks, {issuer, audience:client, algorithms:['RS256'],requiredClaims:['sub','exp']});
      if (payload.sub !== sub) throw Error('Apple account mismatch');
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bytes(uid)}, await key(),
        bytes(data.refresh_token || refresh));
      return encode(iv) + '.' + encode(ciphertext);
    },
    async revoke(uid, sealed) {
      const [iv, cipher] = sealed.split('.');
      const raw = await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(iv),additionalData:bytes(uid)},await key(),decode(cipher));
      const response = await apple('revoke',{token:new TextDecoder().decode(raw),token_type_hint:'refresh_token'});
      if (response.status !== 200) throw Error('Apple revocation unavailable');
    }
  };
}

// A live user lookup also rejects JWTs left over from a deleted account.
// Failure to revoke must never trap a user in an undeletable account.
async function accountAction(db, uid, token, b, apple) {
  const {data,error} = await db.auth.getUser(token);
  if (error || data?.user?.id !== uid) throw Error('Sign in again');
  const identity = data.user.identities?.find(i => i.provider === 'apple');
  const table = db.from('shed_apple_grants');
  if (b.op === 'apple_grant') {
    const sub = identity?.identity_data?.sub || identity?.id;
    if (!sub) throw Error('No Apple identity');
    const sealed = await apple.seal(uid,sub,b.refresh);
    const saved = await table.upsert({user_id:uid,sealed});
    if (saved.error) throw Error('Grant unavailable');
    return {ok:true};
  }
  if (b.op !== 'delete_me' || b.confirm !== 'DELETE') throw Error('Missing confirmation');
  const stored = await table.select('sealed').eq('user_id',uid).maybeSingle();
  if (stored.error) throw Error('Could not check Apple sign-in');
  if (!stored.data) return {apple:identity ? 'manual' : 'none'};
  try {
    await apple.revoke(uid,stored.data.sealed);
    return {apple:'revoked'};
  } catch {
    // Keep the grant for a retry unless the user explicitly chooses the
    // manual path. Pre-42 clients always display the manual instructions.
    return b.privacyVersion === 1 && b.manualApple !== true ? {retry:true} : {apple:'manual'};
  }
}
module.exports = {appleService,accountAction};
