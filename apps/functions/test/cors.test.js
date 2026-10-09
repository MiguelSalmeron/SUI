const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const original = Module._load;
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith('/http/cors.js') && name === '../chat/config') {
    return {
      ALLOWED_ORIGINS: { value: () => 'https://xsui.app,https://xsui.web.app' },
    };
  }
  return original.call(this, name, parent, ...args);
};
const { setCorsHeaders } = require('../lib/http/cors.js');
Module._load = original;

function preflight(origin) {
  const headers = new Map();
  const accepted = setCorsHeaders(
    {
      method: 'OPTIONS',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers':
          'authorization,cache-control,content-type,x-requested-with,x-firebase-appcheck',
      },
    },
    { set: (name, value) => headers.set(name.toLowerCase(), value) },
  );
  return { accepted, headers };
}

for (const origin of ['https://xsui.app', 'https://xsui.web.app']) {
  test(`preflight SSE permite headers enviados por navegador desde ${origin}`, () => {
    const { accepted, headers } = preflight(origin);
    assert.equal(accepted, true);
    assert.equal(headers.get('access-control-allow-origin'), origin);
    assert.equal(headers.get('vary'), 'Origin');
    assert.ok(headers.get('access-control-allow-methods').split(', ').includes('POST'));
    const allowed = headers.get('access-control-allow-headers').toLowerCase().split(', ');
    for (const required of [
      'authorization',
      'cache-control',
      'content-type',
      'x-requested-with',
      'x-firebase-appcheck',
    ]) {
      assert.ok(allowed.includes(required), `Header CORS faltante: ${required}`);
    }
  });
}

test('origen ajeno sigue rechazado sin headers CORS', () => {
  const { accepted, headers } = preflight('https://example.net');
  assert.equal(accepted, false);
  assert.equal(headers.size, 0);
});

test('cliente nativo sin Origin sigue permitido sin wildcard', () => {
  const { accepted, headers } = preflight(undefined);
  assert.equal(accepted, true);
  assert.equal(headers.has('access-control-allow-origin'), false);
});
