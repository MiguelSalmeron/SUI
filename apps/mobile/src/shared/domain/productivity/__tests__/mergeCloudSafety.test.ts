jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));

import type { User } from 'firebase/auth';

const introState = {
  syncEnabled: false,
  accountMode: 'registered',
  previousAnonymousUid: 'guest-uid',
  registerAccount: jest.fn(),
  setPreviousAnonymousUid: jest.fn(),
};

jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: {
    currentUser: {
      uid: 'google-uid',
      isAnonymous: false,
      emailVerified: true,
      providerData: [{ providerId: 'google.com' }],
    } as unknown as User,
  },
}));

jest.mock('@/shared/account/useIntroStore', () => ({
  useIntroStore: {
    getState: () => introState,
  },
}));

jest.mock('../persistence/productivityRepository', () => {
  const actual = jest.requireActual('../persistence/productivityRepository');
  return {
    ...actual,
    clearLocalProductivity: jest.fn(),
    loadLocalProductivity: jest.fn(),
    replaceLocalProductivity: jest.fn(),
  };
});

jest.mock('../sync/syncCoordinator', () => ({
  pullCloudProductivity: jest.fn(),
  synchronizeProductivity: jest.fn(),
}));

import { loadLocalProductivity } from '../persistence/productivityRepository';
import { pullCloudProductivity, synchronizeProductivity } from '../sync/syncCoordinator';
import { useProductivityStore } from '../store/useProductivityStore';
import type { ProductivityData, ProductivityEnvelopeV9 } from '../sync/syncTypes';

const emptyData = (): ProductivityData => ({
  goals: [],
  habits: [],
  weeklyHistory: [],
  streakCount: 0,
  totalXp: 0,
});

const goal = {
  id: 'goal-guest',
  title: 'Meta del invitado',
  deadline: '2026-12-31',
  progress: 0,
  milestones: [],
  completed: false,
  gravity: 'high' as const,
  createdAt: '2026-10-01',
};

const envelope = (data: ProductivityData): ProductivityEnvelopeV9 => ({
  schemaVersion: 9,
  data,
  metadata: {},
  summaryMeta: null,
  outbox: [],
  pullState: {
    syncEpoch: 1,
    cursors: { goals: null, habits: null, snapshots: null },
    needsBootstrap: false,
    needsRebase: false,
  },
  lastSyncedAt: null,
});

describe('resolveCloudMerge con nube vacía', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useProductivityStore.setState({
      goals: [],
      habits: [],
      streak: 0,
      totalXp: 0,
      weeklyHistory: [],
      stateLoaded: false,
      localLoaded: false,
      syncStatus: 'local',
    });
    (pullCloudProductivity as jest.Mock).mockResolvedValue({
      data: emptyData(),
      metadata: {},
      summaryMeta: null,
      pullState: envelope(emptyData()).pullState,
    });
    (synchronizeProductivity as jest.Mock).mockImplementation(async (_uid, data) => ({
      ...envelope(data),
      lastSyncedAt: '2026-10-22T12:00:00.000Z',
      pending: 0,
      accepted: 1,
      replayed: 0,
      rejected: 0,
      collisions: 0,
      migratedLegacy: false,
      pages: 1,
      compacted: 0,
      epochResets: 0,
    }));
    (loadLocalProductivity as jest.Mock).mockImplementation(async (uid?: string | null) =>
      uid === 'guest-uid' ? envelope({ ...emptyData(), goals: [goal] }) : envelope(emptyData()),
    );
  });

  it('no borra las metas del invitado si el usuario elige "usar nube" y la nube está vacía', async () => {
    await useProductivityStore.getState().resolveCloudMerge('cloud');

    const state = useProductivityStore.getState();
    expect(state.goals).toHaveLength(1);
    expect(state.goals[0].id).toBe('goal-guest');
    expect(synchronizeProductivity).toHaveBeenCalledTimes(1);
    expect(introState.registerAccount).toHaveBeenCalledWith(true);
  });
});
