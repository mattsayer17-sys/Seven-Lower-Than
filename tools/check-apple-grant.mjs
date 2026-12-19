// Synthetic identities and ephemeral keys. No live provider or credentials.
import * as jose from '../.release/account-qa/node_modules/jose/dist/webapi/index.js';
import accounts from '../server/apple-account.js';
import assert from 'node:assert/strict';
const client='com.playshiphead.web',issuer='https://appleid.apple.com';
const signing=await jose.generateKeyPair('ES256',{extractable:true});
const provider=await jose.generateKeyPair('RS256');
const envs={
  SHIPHEAD_GRANT_KEY:Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),
  SHIPHEAD_APPLE_KEY:await jose.exportPKCS8(signing.privateKey),
  SHIPHEAD_APPLE_TEAM_ID:'TESTTEAM01',
  SHIPHEAD_APPLE_KEY_ID:'TESTKEY001'
};
let revoked=false;
const apple=accounts.appleService({
  env:key=>envs[key],
  jose:{...jose,createRemoteJWKSet:url=>{
    assert.equal(url.href,issuer+'/auth/keys');
    return async()=>provider.publicKey;
  }},
  request:async (url,{method,body})=>{
    assert.equal(body.get('client_id'),client);
    assert.equal(method,'POST');
    const token=await jose.jwtVerify(body.get('client_secret'),signing.publicKey,{
      issuer:'TESTTEAM01',audience:issuer,subject:client,algorithms:['ES256'],maxTokenAge:300
    });
    assert.equal(token.protectedHeader.kid,'TESTKEY001');
    if(url===issuer+'/auth/token'){
      const id_token=await new jose.SignJWT({}).setProtectedHeader({alg:'RS256'}).setIssuer(issuer)
        .setSubject('test-subject').setAudience(client).setExpirationTime('1m').sign(provider.privateKey);
      return Response.json({id_token});
    }
    assert.equal(url,issuer+'/auth/revoke');
    assert.equal(body.get('token_type_hint'),'refresh_token');
    assert.equal(body.get('token'),'test-provider-token');
    revoked=true;
    return new Response(null,{status:200});
  }
});
await assert.rejects(apple.seal('test','different-user','test-provider-token'),/mismatch/);
const sealed=await apple.seal('test','test-subject','test-provider-token');
assert.equal(revoked,false);
await apple.revoke('test',sealed);
assert.equal(revoked,true);
console.log('PASS Apple client signature, identity claims, subject binding, sealed grant and revoke request using simulated endpoints');
