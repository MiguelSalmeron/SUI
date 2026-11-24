jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: { uid: 'cuenta', isAnonymous: false, providerData: [] } },
}));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));
jest.mock('@/shared/account/useIntroStore', () => ({
  useIntroStore: { getState: () => ({ syncEnabled: mockSyncEnabled }) },
}));
jest.mock('../sync/syncApi', () => ({ requestProductivitySync: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useProductivityStore } from '../store/useProductivityStore';
import { productivityRuntime } from '../store/productivityRuntime';
import { requestProductivitySync } from '../sync/syncApi';
import { applyChatPlan } from '../store/applyChatPlan';
import {
  persistLocalProductivity,
  loadLocalProductivity,
  replaceLocalProductivity,
} from '../persistence/productivityRepository';
import { toProductivityData } from '../store/productivityMappers';
import type { SyncRequestV9, SyncResponseV9 } from '../sync/syncTypes';

let mockSyncEnabled = false;
const store = useProductivityStore;
const cursors = { goals: null, habits: null, snapshots: null };
const response = (request: SyncRequestV9): SyncResponseV9 => ({
  schemaVersion: 9,
  resetRequired: false,
  syncEpoch: 1,
  compacted: 0,
  outcomes: request.mutations.map((mutation) => ({
    mutationId: mutation.mutationId,
    status: 'applied',
    serverRevision: 1,
  })),
  changes: [],
  summary: null,
  cursors,
  upperBound: { seconds: 1, nanoseconds: 0 },
  hasMore: false,
});

beforeEach(async () => {
  mockSyncEnabled = false;
  (AsyncStorage as unknown as { __reset: () => void }).__reset();
  productivityRuntime.loadedForUid = 'cuenta';
  productivityRuntime.syncInFlight = false;
  productivityRuntime.syncQueued = false;
  store.setState({
    goals: [],
    habits: [],
    weeklyHistory: [],
    streak: 0,
    totalXp: 0,
    stateLoaded: true,
    localLoaded: true,
  });
  const id = store
    .getState()
    .addGoal({ title: 'Antes', deadline: '2099-12-01', milestones: ['Paso previo'] })!;
  store.getState().addHabit({ title: 'Hábito previo' });
  await replaceLocalProductivity(
    toProductivityData(store.getState()),
    {},
    null,
    { syncEpoch: 1, cursors, needsBootstrap: false, needsRebase: false },
    'cuenta',
  );
  await persistLocalProductivity(toProductivityData(store.getState()), 'cuenta');
  expect(store.getState().goals[0].id).toBe(id);
});

it('red diferida no bloquea guardado local ni borra edición, baja o plan confirmado', async () => {
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  jest.mocked(requestProductivitySync).mockImplementation(async (request) => {
    if (calls++ === 0) {
      entered();
      await gate;
    }
    return response(request);
  });
  mockSyncEnabled = true;
  const sync = store.getState().syncNow();
  await started;
  const originalId = store.getState().goals[0].id;
  store.getState().updateGoal(originalId, {
    title: 'Edición durante sync',
    deadline: '2099-12-01',
    gravity: 'low',
  });
  store.getState().removeHabit(store.getState().habits[0].id);
  await store.getState().saveState();
  expect((await loadLocalProductivity('cuenta')).data.goals[0].title).toBe('Edición durante sync');
  const saved = await applyChatPlan({
    owner: 'cuenta',
    operationId: 'durante-sync',
    destination: { kind: 'existing', goalId: originalId },
    proposal: {
      title: 'Plan',
      milestones: [{ id: 'nuevo', title: 'Hito confirmado', estimatedMinutes: 12 }],
    },
  });
  expect(
    (await loadLocalProductivity('cuenta')).data.goals[0].milestones.some(
      (step) => step.id === saved.milestoneIds[0],
    ),
  ).toBe(true);
  mockSyncEnabled = false;
  release();
  await sync;
  await store.getState().saveState();
  const final = await loadLocalProductivity('cuenta');
  expect(final.data.goals[0].title).toBe('Edición durante sync');
  expect(final.data.goals[0].milestones.some((step) => step.id === saved.milestoneIds[0])).toBe(
    true,
  );
  expect(final.data.habits).toEqual([]);
  expect(store.getState().goals[0].title).toBe('Edición durante sync');
});
