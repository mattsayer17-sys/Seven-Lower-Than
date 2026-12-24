'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Exercise the real request boundary locally. No network, credentials or accounts.
function fixture() {
  const url = 'https://local.invalid';
  const calls = [];
  let serve;
  const claims = { sub: 'player', iss: url + '/auth/v1', role: 'authenticated' };
  const db = { auth: { getClaims: async token => {
    if (token === 'valid') return { data: { claims } };
    if (token === 'other') return { data: { claims: { ...claims, iss: 'elsewhere' } } };
    return { error: true };
  } } };
  const source = fs.readFileSync('server/entry.mjs', 'utf8').replace(/^import .*;$/gm, '');
  vm.runInNewContext(source, {
    URL, Response, TextDecoder, Uint8Array, createClient: () => db,
    Deno: { env: { get: key => key === 'SUPABASE_URL' ? url : undefined }, serve: fn => { serve = fn; } },
    handler: { handle: async (client, uid) => { calls.push(uid); return { body: {}, status: 200 }; } }
  });
  const send = (token, body = '{}', path = '') => serve(new Request(url+path, {
    method: 'POST', body, headers: token ? { Authorization: 'Bearer ' + token } : {}
  }));
  return { calls, send };
}
test('edge requires verified project identity before entering game logic', async () => {
  const { send, calls } = fixture();
  for (const token of ['', 'rejected', 'other']) assert.equal((await send(token)).status, 401);
  assert.deepEqual(calls, []);
  assert.equal((await send('valid')).status, 200);
  assert.deepEqual(calls, ['player']);
});
test('edge rejects malformed and oversized bodies before processing', async () => {
  const { send, calls } = fixture();
  for (const body of ['{', '[]', 'null']) assert.equal((await send('valid', body)).status, 400);
  assert.equal((await send('valid', ' '.repeat(1048577))).status, 413);
  assert.deepEqual(calls, []);
});

test('reminders cannot be triggered by a signed-in player without a scheduler ticket', async () => {
  const {send,calls}=fixture();
  assert.equal((await send('valid','{}','?job=reminders62')).status,403);
  assert.deepEqual(calls,[]);
});
