import AsyncStorage from '@react-native-async-storage/async-storage';
import { emptyAdaptiveProfile } from '@sui/contracts';
import {
  applyProfileSyncResponse,
  makeProfileSyncRequest,
  usePlanningStore,
} from '../store/usePlanningStore';
const fact = {
  id: 'session:1',
  kind: 'completed' as const,
  occurredAt: new Date().toISOString(),
  localDate: '2026-10-09',
  localHour: 10,
  durationMinutes: 15,
  subjectKind: 'goal' as const,
};
beforeEach(async () => {
  await usePlanningStore.getState().switchOwner(null);
  await AsyncStorage.clear();
});
it('cuentas separadas y cambios persisten tras reabrir', async () => {
  await usePlanningStore.getState().switchOwner('a');
  usePlanningStore.getState().updatePreferences({ durationMinutes: 15 });
  usePlanningStore.getState().addFact(fact);
  await usePlanningStore.getState().switchOwner('b');
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(25);
  expect(usePlanningStore.getState().profile.facts).toEqual([]);
  await usePlanningStore.getState().switchOwner('a');
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(15);
  expect(usePlanningStore.getState().profile.facts).toHaveLength(1);
});
it('respuesta de dueño anterior no altera sesión actual', async () => {
  await usePlanningStore.getState().switchOwner('a');
  const req = makeProfileSyncRequest();
  await usePlanningStore.getState().switchOwner('b');
  const profile = emptyAdaptiveProfile();
  profile.preferences.durationMinutes = 50;
  applyProfileSyncResponse({ profile, conflicts: [], generationChanged: false }, req, 'a');
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(25);
});
it('borrado confirmado no reintroduce hechos de snapshot local', async () => {
  await usePlanningStore.getState().switchOwner('a');
  usePlanningStore.getState().addFact(fact);
  usePlanningStore.getState().resetLearning();
  const req = makeProfileSyncRequest();
  const profile = emptyAdaptiveProfile();
  profile.generation = 1;
  applyProfileSyncResponse({ profile, conflicts: [], generationChanged: false }, req, 'a');
  expect(usePlanningStore.getState().profile.facts).toEqual([]);
  expect(usePlanningStore.getState().resetPending).toBe(false);
  expect(usePlanningStore.getState().mutationId).toBe(req.mutationId);
});
it('edición durante request conserva patch nuevo', async () => {
  await usePlanningStore.getState().switchOwner('a');
  const req = makeProfileSyncRequest();
  usePlanningStore.getState().updatePreferences({ durationMinutes: 15 });
  applyProfileSyncResponse(
    { profile: emptyAdaptiveProfile(), conflicts: [], generationChanged: false },
    req,
    'a',
  );
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(15);
  expect(usePlanningStore.getState().pending.durationMinutes).toBe(15);
});
it('importación de invitado requiere elección y no importa bloques', async () => {
  await usePlanningStore.getState().switchOwner('local');
  usePlanningStore.getState().updatePreferences({ durationMinutes: 10 });
  await usePlanningStore.getState().switchOwner('a');
  expect(usePlanningStore.getState().importAvailable).toBe(true);
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(25);
  await usePlanningStore.getState().importGuest(true);
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(10);
  expect(usePlanningStore.getState().blocks).toEqual([]);
});
it('rechazo remoto conserva edición hasta resolución explícita', async () => {
  await usePlanningStore.getState().switchOwner('a');
  usePlanningStore.getState().updatePreferences({ durationMinutes: 15 });
  const request = makeProfileSyncRequest();
  const profile = emptyAdaptiveProfile();
  profile.preferences.durationMinutes = 50;
  applyProfileSyncResponse(
    { profile, conflicts: ['durationMinutes'], generationChanged: false },
    request,
    'a',
  );
  expect(usePlanningStore.getState().syncStatus).toBe('conflict');
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(15);
  usePlanningStore.getState().resolveConflict(false);
  expect(usePlanningStore.getState().profile.preferences.durationMinutes).toBe(50);
});
