jest.mock('@/shared/infrastructure/firebase/firebase', () => ({
  auth: { currentUser: null },
  getAppCheckToken: jest.fn(async () => ''),
}));
import { auth } from '@/shared/infrastructure/firebase/firebase';
import type { SyncRequestV9 } from '../sync/syncTypes';
const mockedAuth = auth as unknown as {
  currentUser: { uid: string; getIdToken: () => Promise<string> } | null;
};
const request: SyncRequestV9 = {
  schemaVersion: 9,
  deviceId: 'device',
  mutations: [],
  pull: {
    mode: 'bootstrap',
    syncEpoch: null,
    cursors: { goals: null, habits: null, snapshots: null },
    upperBound: null,
  },
};

it('sync rechaza cuenta distinta antes de pedir token', async () => {
  process.env.EXPO_PUBLIC_SYNC_API_URL = 'https://test.invalid';
  let api!: typeof import('../sync/syncApi');
  jest.isolateModules(() => {
    api = require('../sync/syncApi');
  });
  const getIdToken = jest.fn(async () => 'token');
  mockedAuth.currentUser = { uid: 'cuenta-b', getIdToken };
  await expect(api.requestProductivitySync(request, 'cuenta-a')).rejects.toThrow(
    'sync-auth-required',
  );
  expect(getIdToken).not.toHaveBeenCalled();
});

it('sync no envía datos si cuenta cambia mientras obtiene token', async () => {
  process.env.EXPO_PUBLIC_SYNC_API_URL = 'https://test.invalid';
  let api!: typeof import('../sync/syncApi');
  jest.isolateModules(() => {
    api = require('../sync/syncApi');
  });
  let release!: (value: string) => void;
  mockedAuth.currentUser = {
    uid: 'cuenta-a',
    getIdToken: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  };
  const pending = api.requestProductivitySync(request, 'cuenta-a');
  mockedAuth.currentUser = { uid: 'cuenta-b', getIdToken: async () => 'otro-token' };
  release('token-anterior');
  await expect(pending).rejects.toThrow('sync-owner-changed');
});
