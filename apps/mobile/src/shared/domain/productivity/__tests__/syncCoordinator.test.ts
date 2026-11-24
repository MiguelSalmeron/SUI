jest.mock('../sync/syncApi', () => ({ requestProductivitySync: jest.fn() }));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { synchronizeProductivity, type SyncDependencies } from '../sync/syncCoordinator';
import {
  persistLocalProductivity,
  writeLocalProductivity,
} from '../persistence/productivityRepository';
import type {
  ProductivityData,
  ProductivityEnvelopeV9,
  SyncMetadata,
  SyncMutation,
  SyncResponseV9,
} from '../sync/syncTypes';

const emptyData = (): ProductivityData => ({
  goals: [],
  habits: [],
  weeklyHistory: [],
  streakCount: 0,
  totalXp: 0,
});
const cursors = { goals: null, habits: null, snapshots: null };
const timestamp = { seconds: 1, nanoseconds: 0 };
const metadata: SyncMetadata = {
  schemaVersion: 2,
  serverRevision: 1,
  localRevision: 1,
  updatedAt: '2026-08-30T00:00:00.000Z',
  deviceId: 'device-a',
  fingerprint: 'local',
};
const mutation: SyncMutation = {
  mutationId: 'mutation-1',
  entityType: 'habit',
  entityId: 'habit-1',
  operation: 'upsert',
  payload: {
    id: 'habit-1',
    title: 'Local',
    completed: false,
    frequency: 'daily',
    streak: 0,
    createdAt: '2026-08-30',
  },
  baseServerRevision: 1,
  deviceId: 'device-a',
  clientUpdatedAt: '2026-08-30T00:00:00.000Z',
  fingerprint: 'local',
};

const envelope = (outbox: SyncMutation[] = [mutation]): ProductivityEnvelopeV9 => ({
  schemaVersion: 9,
  data: { ...emptyData(), habits: [mutation.payload as ProductivityData['habits'][number]] },
  metadata: { 'habit:habit-1': metadata },
  summaryMeta: null,
  outbox,
  pullState: { syncEpoch: 0, cursors, needsBootstrap: false, needsRebase: false },
  lastSyncedAt: null,
});

const response = (overrides: Partial<SyncResponseV9> = {}): SyncResponseV9 => ({
  schemaVersion: 9,
  resetRequired: false,
  syncEpoch: 0,
  compacted: 0,
  outcomes: [],
  changes: [],
  summary: null,
  cursors,
  upperBound: timestamp,
  hasMore: false,
  ...overrides,
});

const dependencies = (
  local: ProductivityEnvelopeV9,
  requestSync: SyncDependencies['requestSync'],
  loadLocal: SyncDependencies['loadLocal'] = jest.fn(async () => local),
): SyncDependencies => ({
  persistLocal: jest.fn(async () => local),
  loadLocal,
  writeLocal: jest.fn(async () => undefined),
  requestSync,
  getDeviceId: jest.fn(async () => 'device-a'),
  now: () => '2026-08-30T01:00:00.000Z',
});

describe('productivity sync coordinator v9', () => {
  it('retiene outbox si respuesta se pierde', async () => {
    const local = envelope();
    const deps = dependencies(
      local,
      jest.fn(async () => {
        throw new Error('network');
      }),
    );
    await expect(synchronizeProductivity('owner', local.data, deps)).rejects.toThrow('network');
    expect(deps.writeLocal).not.toHaveBeenCalled();
    expect(local.outbox).toEqual([mutation]);
  });

  it('conserva mutación creada durante vuelo', async () => {
    const initial = envelope();
    const newer: SyncMutation = {
      ...mutation,
      mutationId: 'mutation-2',
      fingerprint: 'newer',
      payload: { ...(mutation.payload as ProductivityData['habits'][number]), title: 'Nueva' },
    };
    const latest = envelope([newer]);
    latest.data.habits[0].title = 'Nueva';
    const deps = dependencies(
      initial,
      jest.fn(async () =>
        response({
          outcomes: [{ mutationId: 'mutation-1', status: 'applied', serverRevision: 2 }],
        }),
      ),
      jest.fn(async () => latest),
    );
    const result = await synchronizeProductivity('owner', initial.data, deps);
    expect(result.pending).toBe(1);
    expect(result.data.habits[0].title).toBe('Nueva');
  });

  it('stale recibe estado autoritativo y converge', async () => {
    const local = envelope();
    const authoritative = {
      entityType: 'habit' as const,
      entityId: 'habit-1',
      data: { ...(mutation.payload as ProductivityData['habits'][number]), title: 'Servidor' },
      meta: {
        schemaVersion: 2 as const,
        serverRevision: 2,
        originDeviceId: 'device-b',
        clientUpdatedAt: '2026-08-30T00:00:01.000Z',
        fingerprint: 'server',
        lastMutationId: 'other',
      },
      serverUpdatedAt: timestamp,
    };
    const deps = dependencies(
      local,
      jest.fn(async () =>
        response({
          outcomes: [
            {
              mutationId: 'mutation-1',
              status: 'rejected',
              serverRevision: 2,
              reason: 'stale',
              authoritative,
            },
          ],
        }),
      ),
    );
    const result = await synchronizeProductivity('owner', local.data, deps);
    expect(result.rejected).toBe(1);
    expect(result.pending).toBe(0);
    expect(result.data.habits[0].title).toBe('Servidor');
  });

  it('pagina con upper bound fijo y mutaciones sólo en primera página', async () => {
    const local = envelope();
    const requestSync = jest
      .fn()
      .mockResolvedValueOnce(
        response({
          hasMore: true,
          cursors: { ...cursors, habits: { ...timestamp, documentId: 'habit-1' } },
        }),
      )
      .mockResolvedValueOnce(
        response({
          outcomes: [{ mutationId: 'mutation-1', status: 'replayed', serverRevision: 2 }],
        }),
      );
    const result = await synchronizeProductivity(
      'owner',
      local.data,
      dependencies(local, requestSync),
    );
    expect(result.pages).toBe(2);
    expect(requestSync.mock.calls[0][0].mutations).toHaveLength(1);
    expect(requestSync.mock.calls[1][0].mutations).toHaveLength(0);
    expect(requestSync.mock.calls[1][0].pull.upperBound).toEqual(timestamp);
  });

  it('epoch distinto hace bootstrap, descarta entidad compactada y luego pull', async () => {
    let state = envelope();
    const requestSync = jest
      .fn()
      .mockResolvedValueOnce(response({ resetRequired: true, syncEpoch: 2 }))
      .mockResolvedValueOnce(response({ syncEpoch: 2 }))
      .mockResolvedValueOnce(response({ syncEpoch: 2 }));
    const deps: SyncDependencies = {
      persistLocal: jest.fn(async () => state),
      loadLocal: jest.fn(async () => state),
      writeLocal: jest.fn(async (value) => {
        state = value;
      }),
      requestSync,
      getDeviceId: jest.fn(async () => 'device-a'),
      now: () => '2026-08-30T01:00:00.000Z',
    };

    const result = await synchronizeProductivity('owner', state.data, deps);

    expect(result.epochResets).toBe(1);
    expect(result.pending).toBe(0);
    expect(result.data.habits).toEqual([]);
    expect(requestSync.mock.calls.map((call) => call[0].pull.mode)).toEqual([
      'incremental',
      'bootstrap',
      'incremental',
    ]);
    expect(requestSync.mock.calls[2][0].mutations).toEqual([]);
  });

  it('bootstrap en frío no persiste datos vacíos antes de descargar de la nube', async () => {
    const emptyBootstrapEnvelope: ProductivityEnvelopeV9 = {
      schemaVersion: 9,
      data: emptyData(),
      metadata: {},
      summaryMeta: null,
      outbox: [],
      pullState: { syncEpoch: null, cursors, needsBootstrap: true, needsRebase: false },
      lastSyncedAt: null,
    };
    let local = { ...emptyBootstrapEnvelope };
    const requestSync = jest
      .fn()
      .mockResolvedValueOnce(
        response({
          syncEpoch: 1,
          changes: [
            {
              entityType: 'habit',
              entityId: 'cloud-habit',
              data: {
                id: 'cloud-habit',
                title: 'Hábito Nube',
                completed: true,
                frequency: 'daily',
                streak: 5,
                createdAt: '2026-09-01',
              },
              meta: {
                schemaVersion: 2,
                originDeviceId: 'other-device',
                clientUpdatedAt: '2026-09-01T10:00:00.000Z',
                fingerprint: 'cloud-fp',
                serverRevision: 1,
                lastMutationId: 'mut-1',
              },
              serverUpdatedAt: timestamp,
            },
          ],
          summary: {
            data: { streakCount: 5, totalXp: 150 },
            meta: {
              schemaVersion: 2,
              originDeviceId: 'other-device',
              clientUpdatedAt: '2026-09-01T10:00:00.000Z',
              fingerprint: 'summary-fp',
              serverRevision: 1,
              lastMutationId: 'mut-2',
            },
            serverUpdatedAt: timestamp,
          },
        }),
      )
      .mockResolvedValueOnce(response({ syncEpoch: 1 }));

    const persistLocalMock = jest.fn(async (data: ProductivityData) => ({
      ...local,
      data,
    }));
    const deps: SyncDependencies = {
      persistLocal: persistLocalMock,
      loadLocal: jest.fn(async () => local),
      writeLocal: jest.fn(async (value) => {
        local = value;
      }),
      requestSync,
      getDeviceId: jest.fn(async () => 'device-a'),
      now: () => '2026-09-01T12:00:00.000Z',
    };

    const result = await synchronizeProductivity('user-bootstrap', emptyData(), deps);

    expect(persistLocalMock).not.toHaveBeenCalled();
    expect(result.data.habits).toHaveLength(1);
    expect(result.data.habits[0].title).toBe('Hábito Nube');
    expect(result.data.streakCount).toBe(5);
    expect(result.data.totalXp).toBe(150);
  });

  it('cold bootstrap con snapshot diario sintético generado por normalización no sobrescribe racha ni XP remotos con ceros', async () => {
    const normalizedSyntheticData: ProductivityData = {
      ...emptyData(),
      weeklyHistory: [
        {
          date: '2026-09-01',
          goalsCompleted: 0,
          goalsTotal: 0,
          habitsCompleted: 0,
          habitsTotal: 0,
        },
      ],
      lastResetDate: '2026-09-01',
    };

    let local: ProductivityEnvelopeV9 = {
      schemaVersion: 9,
      data: normalizedSyntheticData,
      metadata: {},
      summaryMeta: null,
      outbox: [],
      pullState: { syncEpoch: null, cursors, needsBootstrap: true, needsRebase: false },
      lastSyncedAt: null,
    };

    const requestSync = jest
      .fn()
      .mockResolvedValueOnce(
        response({
          syncEpoch: 1,
          changes: [
            {
              entityType: 'habit',
              entityId: 'cloud-habit',
              data: {
                id: 'cloud-habit',
                title: 'Hábito Nube',
                completed: true,
                frequency: 'daily',
                streak: 15,
                createdAt: '2026-09-01',
              },
              meta: {
                schemaVersion: 2,
                originDeviceId: 'other-device',
                clientUpdatedAt: '2026-09-01T10:00:00.000Z',
                fingerprint: 'cloud-fp',
                serverRevision: 1,
                lastMutationId: 'mut-1',
              },
              serverUpdatedAt: timestamp,
            },
          ],
          summary: {
            data: { streakCount: 15, totalXp: 450 },
            meta: {
              schemaVersion: 2,
              originDeviceId: 'other-device',
              clientUpdatedAt: '2026-09-01T10:00:00.000Z',
              fingerprint: 'summary-fp',
              serverRevision: 1,
              lastMutationId: 'mut-2',
            },
            serverUpdatedAt: timestamp,
          },
        }),
      )
      .mockResolvedValueOnce(response({ syncEpoch: 1 }));

    let storedEnvelope = local;
    const { persistLocalProductivity } = jest.requireActual(
      '../persistence/productivityRepository',
    );
    const deps: SyncDependencies = {
      persistLocal: jest.fn(async (d, u) => {
        const env = await persistLocalProductivity(d, u);
        storedEnvelope = env;
        return env;
      }),
      loadLocal: jest.fn(async () => storedEnvelope),
      writeLocal: jest.fn(async (value) => {
        storedEnvelope = value;
      }),
      requestSync,
      getDeviceId: jest.fn(async () => 'device-a'),
      now: () => '2026-09-01T12:00:00.000Z',
    };

    const result = await synchronizeProductivity(
      'user-bootstrap-synthetic',
      normalizedSyntheticData,
      deps,
    );

    expect(deps.persistLocal).not.toHaveBeenCalled();
    expect(result.data.streakCount).toBe(15);
    expect(result.data.totalXp).toBe(450);
    expect(storedEnvelope.outbox.filter((m) => m.entityType === 'summary')).toHaveLength(0);
  });

  it('bootstrap con nube vacía conserva el estado local y lo vuelve a subir', async () => {
    (AsyncStorage as unknown as { __reset: () => void }).__reset();
    const localData: ProductivityData = {
      ...emptyData(),
      habits: [
        {
          id: 'habit-local',
          title: 'Hábito local',
          completed: false,
          frequency: 'daily',
          streak: 2,
          createdAt: '2026-10-01',
        },
      ],
      streakCount: 2,
      totalXp: 20,
    };
    const seeded = await persistLocalProductivity(localData, 'user-empty-cloud');
    // Simula un sobre que ya estaba marcado como sincronizado: sin outbox.
    let stored: ProductivityEnvelopeV9 = { ...seeded, outbox: [] };
    await writeLocalProductivity(stored, 'user-empty-cloud');

    const requestSync = jest
      .fn()
      .mockResolvedValueOnce(response({ syncEpoch: 1 }))
      .mockImplementationOnce(async (request: { mutations: SyncMutation[] }) =>
        response({
          syncEpoch: 1,
          outcomes: request.mutations.map((item) => ({
            mutationId: item.mutationId,
            status: 'applied' as const,
            serverRevision: 1,
          })),
        }),
      );

    const deps: SyncDependencies = {
      persistLocal: jest.fn(async (data, uid, options) => {
        const envelope = await persistLocalProductivity(data, uid, options);
        stored = envelope;
        return envelope;
      }),
      loadLocal: jest.fn(async () => stored),
      writeLocal: jest.fn(async (value) => {
        stored = value;
      }),
      requestSync,
      getDeviceId: jest.fn(async () => 'device-a'),
      now: () => '2026-10-22T12:00:00.000Z',
    };

    const result = await synchronizeProductivity('user-empty-cloud', localData, deps);

    expect(requestSync.mock.calls[0][0].pull.mode).toBe('bootstrap');
    const retryMutations = requestSync.mock.calls[1][0].mutations as SyncMutation[];
    const localHabit = retryMutations.find((item) => item.entityId === 'habit-local');
    expect(localHabit).toBeDefined();
    expect(localHabit?.baseServerRevision).toBe(0);
    expect(localHabit?.operation).toBe('upsert');
    expect(result.data.habits).toHaveLength(1);
    expect(result.data.habits[0].id).toBe('habit-local');
    expect(stored.outbox).toHaveLength(0);
  });

  it('bootstrap con nube vacía no reencola un estado local vacío', async () => {
    (AsyncStorage as unknown as { __reset: () => void }).__reset();
    const emptyBootstrapEnvelope: ProductivityEnvelopeV9 = {
      schemaVersion: 9,
      data: emptyData(),
      metadata: {},
      summaryMeta: null,
      outbox: [],
      pullState: { syncEpoch: null, cursors, needsBootstrap: true, needsRebase: false },
      lastSyncedAt: null,
    };
    const persistLocalMock = jest.fn(async () => emptyBootstrapEnvelope);
    const deps: SyncDependencies = {
      persistLocal: persistLocalMock,
      loadLocal: jest.fn(async () => emptyBootstrapEnvelope),
      writeLocal: jest.fn(async () => undefined),
      requestSync: jest
        .fn()
        .mockResolvedValueOnce(response({ syncEpoch: 1 }))
        .mockResolvedValueOnce(response({ syncEpoch: 1 })),
      getDeviceId: jest.fn(async () => 'device-a'),
      now: () => '2026-10-22T12:00:00.000Z',
    };

    await synchronizeProductivity('user-empty-local', emptyData(), deps);

    expect(persistLocalMock).not.toHaveBeenCalled();
  });

  it('rebase actualiza baseServerRevision de mutaciones pendientes en outbox tras completar respuesta previa', async () => {
    const initial = envelope();
    const newer: SyncMutation = {
      ...mutation,
      mutationId: 'mutation-2',
      baseServerRevision: 1,
      fingerprint: 'newer',
      payload: {
        ...(mutation.payload as ProductivityData['habits'][number]),
        title: 'Nueva Versión',
      },
    };
    const latest = envelope([newer]);
    latest.data.habits[0].title = 'Nueva Versión';

    let writtenEnvelope: ProductivityEnvelopeV9 | undefined;
    const deps = dependencies(
      initial,
      jest.fn(async () =>
        response({
          outcomes: [{ mutationId: 'mutation-1', status: 'applied', serverRevision: 2 }],
        }),
      ),
      jest.fn(async () => latest),
    );
    deps.writeLocal = jest.fn(async (env) => {
      writtenEnvelope = env;
    });

    const result = await synchronizeProductivity('owner', initial.data, deps);
    expect(result.pending).toBe(1);
    expect(writtenEnvelope!.outbox[0].baseServerRevision).toBe(2);
  });
});
