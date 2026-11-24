const test = require('node:test');
const assert = require('node:assert/strict');
const {
  emptyAdaptiveProfile,
  parseAdaptiveProfile,
  parseAdaptiveProfileSyncRequest,
  parsePlanningPreferences,
} = require('../dist');
test('defaults y parser rechazan horarios inválidos, exceso y campos nuevos', () => {
  const profile = emptyAdaptiveProfile();
  assert.ok(parseAdaptiveProfile(profile));
  assert.equal(parsePlanningPreferences({ ...profile.preferences, enabled: true }), null);
  assert.equal(parsePlanningPreferences({ ...profile.preferences, durationMinutes: 0 }), null);
  assert.equal(parsePlanningPreferences({ ...profile.preferences, random: true }), null);
  assert.equal(
    parsePlanningPreferences({
      ...profile.preferences,
      windows: [{ day: 'mon', startMinute: 900, endMinute: 800 }],
    }),
    null,
  );
});
test('wire valida generación, revisión, patch y hechos', () => {
  const profile = emptyAdaptiveProfile();
  const req = {
    mutationId: 'd:1',
    baseRevision: 0,
    generation: 0,
    basePreferences: profile.preferences,
    patch: {},
    facts: [],
    reset: false,
  };
  assert.ok(parseAdaptiveProfileSyncRequest(req));
  assert.equal(parseAdaptiveProfileSyncRequest({ ...req, generation: -1 }), null);
  assert.equal(parseAdaptiveProfileSyncRequest({ ...req, patch: { unrelated: true } }), null);
  assert.equal(parseAdaptiveProfileSyncRequest({ ...req, facts: [{ id: 'private title' }] }), null);
});
