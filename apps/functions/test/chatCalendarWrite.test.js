const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

let flag = 'false';
let owner = 'owner';
let path;
const original = Module._load;
Module._load = function (name, parent, ...args) {
  if (parent?.filename.endsWith('/connections/googleCalendar.js')) {
    if (name === 'firebase-functions/v2/https')
      return { onRequest: (_options, handler) => handler };
    if (name === 'firebase-functions/params')
      return {
        defineSecret: () => ({}),
        defineString: (key) => ({
          value: () => (key === 'CHAT_CALENDAR_WRITES_ENABLED' ? flag : ''),
        }),
      };
    if (name === '../chat/auth')
      return { authenticateBearer: async () => ({ ok: true, uid: owner }) };
    if (name === '../http/appCheck') return { verifyAppCheckHeader: async () => true };
    if (name === '../http/cors') return { setCorsHeaders: () => true };
    if (name === '../chat/firebase') {
      const ref = (prefix) => ({
        collection: (id) => ref(prefix + '/' + id),
        doc: (id) => ref(prefix + '/' + id),
        get: async () => {
          path = prefix;
          return {
            exists: true,
            data: () => ({
              accessToken: 'test',
              expiresAt: Date.now() + 3_600_000,
              scope: 'https://www.googleapis.com/auth/calendar.events',
            }),
          };
        },
      });
      return { firestore: ref('') };
    }
  }
  return original.call(this, name, parent, ...args);
};
const { googleCalendarChatWrite } = require('../lib/connections/googleCalendar');
Module._load = original;

async function apply(action) {
  let status = 200;
  let result;
  const response = {
    status: (code) => {
      status = code;
      return response;
    },
    json: (body) => {
      result = body;
    },
  };
  await googleCalendarChatWrite({ method: 'POST', body: action, headers: {} }, response);
  return { status, result };
}

const fresh = {
  title: 'Bloque de escritura',
  start: '2026-12-01T09:00:00-06:00',
  end: '2026-12-01T10:00:00-06:00',
  timeZone: 'America/Managua',
  operationId: 'a'.repeat(32),
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('escritura apagada conserva la cuenta sin llamar a Google', async () => {
  assert.equal((await apply(fresh)).status, 503);
  assert.equal(path, undefined);
});

test('crear usa ID estable y recupera resultado al recibir conflicto en el reintento', async () => {
  flag = 'true';
  owner = 'owner';
  let event;
  let creates = 0;
  global.fetch = async (url, init) => {
    assert.match(String(url), /\/calendars\/primary\/events/);
    if (init.method === 'POST') {
      creates++;
      if (event) return reply({}, 409);
      event = JSON.parse(init.body);
      return reply(event);
    }
    return reply(event);
  };
  assert.equal((await apply(fresh)).result.eventId, `sui${fresh.operationId}`);
  assert.equal((await apply(fresh)).result.eventId, event.id);
  assert.equal(creates, 2);
  assert.equal(path, '/users/owner/connections/google_calendar');
});

test('mover preserva duración, usa If-Match y detecta versiones nuevas', async () => {
  flag = 'true';
  let moved = 0;
  let event = {
    id: 'evento',
    etag: '"previo"',
    organizer: { self: true },
    start: { dateTime: '2026-12-01T08:00:00-06:00' },
    end: { dateTime: '2026-12-01T09:00:00-06:00' },
  };
  global.fetch = async (_url, init) => {
    if (init.method !== 'PATCH') return reply(event);
    assert.equal(init.headers['If-Match'], '"previo"');
    moved++;
    event = { ...event, etag: '"nuevo"', ...JSON.parse(init.body) };
    return reply(event);
  };
  const action = { ...fresh, ref: 1, target: { id: 'evento', etag: '"previo"' } };
  assert.equal((await apply(action)).status, 200);
  assert.equal((await apply(action)).status, 200);
  assert.equal((await apply({ ...action, operationId: 'b'.repeat(32) })).status, 409);
  assert.equal(moved, 1);
});
