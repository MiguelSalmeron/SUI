const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { emptyAdaptiveProfile } = require('@sui/contracts');
let authentication = { ok: true, uid: 'owner', emailVerified: true, signInProvider: 'password' };
let appCheck = true;
let stored = null;
let timestamps = [];
let reads = [];
const original = Module._load;
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith('/planning/endpoint.js')) {
    if (name === 'firebase-functions/v2/https')
      return { onRequest: (_options, handler) => handler };
    if (name === '../chat/auth') return { authenticateBearer: async () => authentication };
    if (name === '../http/appCheck') return { verifyAppCheckHeader: async () => appCheck };
    if (name === '../http/cors') return { setCorsHeaders: () => true };
    if (name === '../chat/firebase') {
      const collection = (path) => ({
        doc: (id) => ({
          path: `${path}/${id}`,
          collection: (child) => collection(`${path}/${id}/${child}`),
        }),
      });
      return {
        firestore: {
          collection,
          runTransaction: async (fn) =>
            fn({
              get: async (ref) => {
                reads.push(ref.path);
                return ref.path.startsWith('rate_limits/')
                  ? { data: () => ({ timestamps }) }
                  : { exists: stored !== null, data: () => stored };
              },
              set: (ref, value) => {
                if (ref.path.startsWith('rate_limits/')) timestamps = value.timestamps;
                else stored = value;
              },
            }),
        },
      };
    }
  }
  return original.call(this, name, parent, ...args);
};
const { syncAdaptiveProfile } = require('../lib/planning/endpoint');
Module._load = original;
const body = () => ({
  mutationId: 'd:1',
  baseRevision: 0,
  generation: 0,
  basePreferences: emptyAdaptiveProfile().preferences,
  patch: {},
  facts: [],
  reset: false,
});
async function invoke(payload = body(), method = 'POST') {
  let status;
  let result;
  const response = {
    status: (value) => {
      status = value;
      return response;
    },
    json: (value) => {
      result = value;
    },
    send: () => undefined,
  };
  await syncAdaptiveProfile(
    { method, body: payload, headers: { authorization: 'Bearer test' } },
    response,
  );
  return { status, result };
}
test('auth y App Check bloquean antes de tocar perfil', async () => {
  reads = [];
  appCheck = false;
  assert.equal((await invoke()).status, 401);
  appCheck = true;
  authentication = { ok: false };
  assert.equal((await invoke()).status, 401);
  for (const auth of [
    { ok: true, uid: 'owner', signInProvider: 'anonymous' },
    { ok: true, uid: 'owner', signInProvider: 'password', emailVerified: false },
  ]) {
    authentication = auth;
    assert.equal((await invoke()).status, 403);
  }
  assert.deepEqual(reads, []);
  authentication = { ok: true, uid: 'owner', emailVerified: true, signInProvider: 'password' };
});
test('UID proviene de auth, wire inválido y método se rechazan', async () => {
  reads = [];
  assert.equal((await invoke({ ...body(), uid: 'other' })).status, 400);
  assert.equal((await invoke(body(), 'GET')).status, 405);
  assert.equal((await invoke()).status, 200);
  assert.ok(reads.includes('users/owner/adaptiveProfile/state'));
  assert.ok(reads.every((path) => !path.includes('other')));
});
test('perfil corrupto falla cerrado; rate limit responde 429', async () => {
  stored = { generation: 'broken' };
  assert.equal((await invoke()).status, 503);
  stored = emptyAdaptiveProfile();
  timestamps = Array(100).fill(Date.now());
  assert.equal((await invoke()).status, 429);
  stored = null;
  timestamps = [];
});
