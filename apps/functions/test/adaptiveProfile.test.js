const test = require('node:test');
const assert = require('node:assert/strict');
const { emptyAdaptiveProfile } = require('@sui/contracts');
const { mergeAdaptiveProfile } = require('../lib/planning/profileSync');
const now = Date.parse('2026-10-09T12:00:00Z');
const request = (profile, patch = {}, extra = {}) => ({
  mutationId: 'device:1',
  baseRevision: profile.revision,
  generation: profile.generation,
  basePreferences: profile.preferences,
  patch,
  facts: [],
  reset: false,
  ...extra,
});
const fact = {
  id: 'focus:1',
  kind: 'completed',
  occurredAt: '2026-10-09T10:00:00Z',
  localDate: '2026-10-09',
  localHour: 10,
  durationMinutes: 15,
  subjectKind: 'goal',
};
test('reintento idempotente y hechos deduplicados entre dispositivos', () => {
  const initial = emptyAdaptiveProfile();
  const req = request(initial, {}, { facts: [fact] });
  const first = mergeAdaptiveProfile(initial, req, now).profile;
  assert.equal(initial.revision, 0);
  assert.deepEqual(mergeAdaptiveProfile(first, req, now).profile, first);
  assert.equal(
    mergeAdaptiveProfile(first, request(first, {}, { mutationId: 'device:2', facts: [fact] }), now)
      .profile.facts.length,
    1,
  );
});
test('campos diferentes fusionan; mismo campo devuelve conflicto', () => {
  const initial = emptyAdaptiveProfile();
  const first = mergeAdaptiveProfile(
    initial,
    request(initial, { durationMinutes: 15 }),
    now,
  ).profile;
  assert.deepEqual(
    mergeAdaptiveProfile(first, request(initial, { breakMinutes: 10 }, { mutationId: 'd:2' }), now)
      .conflicts,
    [],
  );
  const conflict = mergeAdaptiveProfile(
    first,
    request(initial, { durationMinutes: 50 }, { mutationId: 'd:3' }),
    now,
  );
  assert.deepEqual(conflict.conflicts, ['durationMinutes']);
  assert.equal(conflict.profile.preferences.durationMinutes, 15);
});
test('borrado impide resurrección desde dispositivo atrasado', () => {
  const initial = emptyAdaptiveProfile();
  const first = mergeAdaptiveProfile(initial, request(initial, {}, { facts: [fact] }), now).profile;
  const reset = mergeAdaptiveProfile(
    first,
    request(first, {}, { mutationId: 'reset:1', reset: true }),
    now,
  ).profile;
  assert.equal(reset.generation, 1);
  assert.equal(reset.facts.length, 0);
  const stale = mergeAdaptiveProfile(
    reset,
    request(first, {}, { mutationId: 'old:1', facts: [fact] }),
    now,
  );
  assert.equal(stale.generationChanged, true);
  assert.equal(stale.profile.facts.length, 0);
  assert.equal(
    mergeAdaptiveProfile(reset, request(first, {}, { mutationId: 'reset:1', reset: true }), now)
      .profile.generation,
    1,
  );
});
test('aprendizaje apagado descarta hechos entrantes; retención acota historial', () => {
  const initial = emptyAdaptiveProfile();
  const off = mergeAdaptiveProfile(
    initial,
    request(initial, { learningEnabled: false }, { facts: [fact] }),
    now,
  ).profile;
  assert.equal(off.facts.length, 0);
  const expired = { ...fact, occurredAt: '2026-08-01T10:00:00Z' };
  assert.equal(
    mergeAdaptiveProfile(initial, request(initial, {}, { facts: [expired] }), now).profile.facts
      .length,
    0,
  );
});
