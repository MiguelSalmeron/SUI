import { runProductivityWrite } from '../persistence/writeQueue';
import {
  EMPTY_PRODUCTIVITY_DATA,
  applyCloudChanges,
  applyPendingMutations,
  emptyPullState,
  getDeviceId,
  hasMeaningfulProductivityData,
  loadLocalProductivity,
  metadataKey,
  pendingMetadata,
  persistLocalProductivity,
  rebasePendingMutations,
  writeLocalProductivity,
} from '../persistence/productivityRepository';
import { requestProductivitySync } from './syncApi';
import type {
  CloudChange,
  MutationOutcomeV9,
  ProductivityData,
  ProductivityEnvelopeV9,
  PullCursors,
  PullStateV9,
  SerializedTimestamp,
  SummaryChange,
  SyncMetadata,
  SyncMutation,
  SyncRequestV9,
  SyncResponseV9,
} from './syncTypes';

export interface CloudProductivity {
  data: ProductivityData;
  metadata: Record<string, SyncMetadata>;
  summaryMeta: SyncMetadata | null;
  pullState: PullStateV9;
}

export interface ProductivitySyncResult extends CloudProductivity {
  lastSyncedAt: string;
  pending: number;
  accepted: number;
  replayed: number;
  rejected: number;
  collisions: number;
  migratedLegacy: boolean;
  pages: number;
  compacted: number;
  epochResets: number;
}

export interface SyncDependencies {
  runLocal?: <T>(task: () => Promise<T>) => Promise<T>;
  persistLocal: typeof persistLocalProductivity;
  loadLocal: typeof loadLocalProductivity;
  writeLocal: typeof writeLocalProductivity;
  requestSync: typeof requestProductivitySync;
  getDeviceId: typeof getDeviceId;
  now: () => string;
}

const defaultDependencies: SyncDependencies = {
  runLocal: runProductivityWrite,
  persistLocal: persistLocalProductivity,
  loadLocal: loadLocalProductivity,
  writeLocal: writeLocalProductivity,
  requestSync: requestProductivitySync,
  getDeviceId,
  now: () => new Date().toISOString(),
};

const localTransaction = <T>(dependencies: SyncDependencies, task: () => Promise<T>): Promise<T> =>
  dependencies.runLocal ? dependencies.runLocal(task) : task();

interface PullResult {
  resetRequired: boolean;
  syncEpoch: number;
  cursors: PullCursors;
  changes: CloudChange[];
  summary: SummaryChange | null;
  outcomes: MutationOutcomeV9[];
  pages: number;
  compacted: number;
}

const pullPages = async (
  deviceId: string,
  mode: 'bootstrap' | 'incremental',
  syncEpoch: number | null,
  initialCursors: PullCursors,
  mutations: SyncMutation[],
  requestSync: typeof requestProductivitySync,
): Promise<PullResult> => {
  let cursors = initialCursors;
  let upperBound: SerializedTimestamp | null = null;
  let pendingMutations = mutations;
  let summary: SummaryChange | null = null;
  let outcomes: MutationOutcomeV9[] = [];
  let changes: CloudChange[] = [];
  let compacted = 0;
  let pages = 0;
  let epoch = syncEpoch ?? 0;
  while (true) {
    const request: SyncRequestV9 = {
      schemaVersion: 9,
      deviceId,
      mutations: pendingMutations,
      pull: { mode, syncEpoch, cursors, upperBound },
    };
    const response: SyncResponseV9 = await requestSync(request);
    pages += 1;
    compacted += response.compacted;
    epoch = response.syncEpoch;
    if (response.resetRequired) {
      return {
        resetRequired: true,
        syncEpoch: epoch,
        cursors,
        changes: [],
        summary: null,
        outcomes: [],
        pages,
        compacted,
      };
    }
    changes = [...changes, ...response.changes];
    summary = response.summary ?? summary;
    outcomes = [...outcomes, ...response.outcomes];
    cursors = response.cursors;
    upperBound = response.upperBound;
    if (!response.hasMore) break;
    pendingMutations = [];
  }
  return {
    resetRequired: false,
    syncEpoch: epoch,
    cursors,
    changes,
    summary,
    outcomes,
    pages,
    compacted,
  };
};

const bootstrap = async (
  dependencies: SyncDependencies,
  deviceId: string,
  uid?: string | null,
  forceRebase = false,
): Promise<{ envelope: ProductivityEnvelopeV9; pages: number; compacted: number }> => {
  const pulled = await pullPages(
    deviceId,
    'bootstrap',
    null,
    emptyPullState().cursors,
    [],
    dependencies.requestSync,
  );
  const cloud = applyCloudChanges(EMPTY_PRODUCTIVITY_DATA, {}, pulled.changes, pulled.summary);
  const next = await localTransaction(dependencies, async () => {
    const latest = await dependencies.loadLocal(uid);
    // Si la nube está vacía pero el disco tiene datos, el bootstrap no puede
    // tratarlos como basura. Se reconstruye el outbox desde cero para volver a
    // subir todo; si no, el pull vacío borraría las metas locales.
    const preserveLocal =
      !forceRebase &&
      !hasMeaningfulProductivityData(cloud.data) &&
      hasMeaningfulProductivityData(latest.data);
    const source = preserveLocal
      ? await dependencies.persistLocal(latest.data, uid, {
          force: true,
          resetServerRevisions: true,
        })
      : latest;
    const outbox =
      forceRebase || source.pullState.needsRebase
        ? rebasePendingMutations(source.outbox, cloud.metadata, cloud.summaryMeta)
        : source.outbox;
    const next: ProductivityEnvelopeV9 = {
      schemaVersion: 9,
      data: preserveLocal ? source.data : applyPendingMutations(cloud.data, outbox),
      metadata: preserveLocal
        ? source.metadata
        : pendingMetadata(cloud.metadata, { ...source, outbox }),
      summaryMeta:
        preserveLocal || outbox.some((item) => item.entityType === 'summary')
          ? source.summaryMeta
          : cloud.summaryMeta,
      outbox,
      pullState: {
        syncEpoch: pulled.syncEpoch,
        cursors: pulled.cursors,
        needsBootstrap: false,
        needsRebase: false,
      },
      lastSyncedAt: source.lastSyncedAt,
    };
    await dependencies.writeLocal(next, uid);
    return next;
  });
  return { envelope: next, pages: pulled.pages, compacted: pulled.compacted };
};

const removeMissingAuthoritative = (
  data: ProductivityData,
  metadata: Record<string, SyncMetadata>,
  mutation: SyncMutation,
): { data: ProductivityData; metadata: Record<string, SyncMetadata> } => {
  if (mutation.entityType === 'summary') return { data, metadata };
  const nextMetadata = { ...metadata };
  delete nextMetadata[metadataKey(mutation.entityType, mutation.entityId)];
  if (mutation.entityType === 'goal') {
    return {
      data: { ...data, goals: data.goals.filter((item) => item.id !== mutation.entityId) },
      metadata: nextMetadata,
    };
  }
  if (mutation.entityType === 'habit') {
    return {
      data: { ...data, habits: data.habits.filter((item) => item.id !== mutation.entityId) },
      metadata: nextMetadata,
    };
  }
  return {
    data: {
      ...data,
      weeklyHistory: data.weeklyHistory.filter((item) => item.date !== mutation.entityId),
    },
    metadata: nextMetadata,
  };
};

const applyOutcomeAuthority = (
  data: ProductivityData,
  metadata: Record<string, SyncMetadata>,
  summaryMeta: SyncMetadata | null,
  outcomes: MutationOutcomeV9[],
  snapshot: SyncMutation[],
) => {
  let current = {
    data,
    metadata: { ...metadata },
    summaryMeta: summaryMeta ? { ...summaryMeta } : null,
  };
  const mutations = new Map(snapshot.map((item) => [item.mutationId, item]));
  for (const outcome of outcomes) {
    const mutation = mutations.get(outcome.mutationId);
    if (!mutation) continue;

    if (outcome.status === 'applied') {
      if (mutation.entityType === 'summary') {
        if (current.summaryMeta) {
          current.summaryMeta = {
            ...current.summaryMeta,
            serverRevision: outcome.serverRevision,
            lastMutationId: outcome.mutationId,
          };
        }
      } else {
        const key = metadataKey(mutation.entityType, mutation.entityId);
        if (current.metadata[key]) {
          current.metadata[key] = {
            ...current.metadata[key],
            serverRevision: outcome.serverRevision,
            lastMutationId: outcome.mutationId,
          };
        }
      }
      continue;
    }

    if (outcome.status !== 'rejected') continue;
    if (outcome.authoritative) {
      const authoritative = outcome.authoritative;
      const cloud =
        'entityType' in authoritative
          ? applyCloudChanges(current.data, current.metadata, [authoritative], null)
          : applyCloudChanges(current.data, current.metadata, [], authoritative);
      current = {
        data: cloud.data,
        metadata: cloud.metadata,
        summaryMeta: 'entityType' in authoritative ? current.summaryMeta : cloud.summaryMeta,
      };
    } else {
      const removed = removeMissingAuthoritative(current.data, current.metadata, mutation);
      current = { ...current, ...removed };
    }
  }
  return current;
};

export const synchronizeProductivity = async (
  uid: string,
  data: ProductivityData | (() => ProductivityData),
  dependencies: SyncDependencies = defaultDependencies,
): Promise<ProductivitySyncResult> => {
  if (dependencies === defaultDependencies)
    dependencies = {
      ...dependencies,
      requestSync: (request) => requestProductivitySync(request, uid ?? null),
    };
  const prepared = await localTransaction(dependencies, async () => {
    const currentData = typeof data === 'function' ? data() : data;
    const stored = await dependencies.loadLocal(uid);
    const needsBootstrap = stored.pullState.needsBootstrap || stored.pullState.syncEpoch === null;
    if (
      needsBootstrap &&
      !hasMeaningfulProductivityData(currentData) &&
      !hasMeaningfulProductivityData(stored.data)
    )
      return stored;
    return dependencies.persistLocal(currentData, uid);
  });
  const deviceId = await dependencies.getDeviceId();
  let pages = 0;
  let compacted = 0;
  let epochResets = 0;
  let bootstrapped = false;
  let initial = prepared;
  if (prepared.pullState.needsBootstrap || prepared.pullState.syncEpoch === null) {
    const result = await bootstrap(dependencies, deviceId, uid);
    initial = result.envelope;
    pages += result.pages;
    compacted += result.compacted;
    bootstrapped = true;
  }

  const snapshot = initial.outbox.slice(0, 50);
  let pulled = await pullPages(
    deviceId,
    'incremental',
    initial.pullState.syncEpoch,
    initial.pullState.cursors,
    snapshot,
    dependencies.requestSync,
  );
  pages += pulled.pages;
  compacted += pulled.compacted;
  if (pulled.resetRequired) {
    epochResets += 1;
    const result = await bootstrap(dependencies, deviceId, uid, true);
    initial = result.envelope;
    pages += result.pages;
    compacted += result.compacted;
    const retrySnapshot = initial.outbox.slice(0, 50);
    snapshot.splice(0, snapshot.length, ...retrySnapshot);
    pulled = await pullPages(
      deviceId,
      'incremental',
      initial.pullState.syncEpoch,
      initial.pullState.cursors,
      retrySnapshot,
      dependencies.requestSync,
    );
    pages += pulled.pages;
    compacted += pulled.compacted;
    if (pulled.resetRequired) throw new Error('sync-epoch-reset-loop');
  }

  const processed = new Set(pulled.outcomes.map((item) => item.mutationId));
  const syncedAt = dependencies.now();
  const next = await localTransaction(dependencies, async () => {
    const latest = await dependencies.loadLocal(uid);
    const remaining = latest.outbox.filter((mutation) => !processed.has(mutation.mutationId));
    const cloud = applyCloudChanges(latest.data, latest.metadata, pulled.changes, pulled.summary);
    const authoritative = applyOutcomeAuthority(
      cloud.data,
      cloud.metadata,
      cloud.summaryMeta,
      pulled.outcomes,
      snapshot,
    );
    const rebasedRemaining = rebasePendingMutations(
      remaining,
      authoritative.metadata,
      authoritative.summaryMeta,
    );
    const next: ProductivityEnvelopeV9 = {
      schemaVersion: 9,
      data: applyPendingMutations(authoritative.data, rebasedRemaining),
      metadata: pendingMetadata(authoritative.metadata, { ...latest, outbox: rebasedRemaining }),
      summaryMeta: rebasedRemaining.some((item) => item.entityType === 'summary')
        ? latest.summaryMeta
        : authoritative.summaryMeta,
      outbox: rebasedRemaining,
      pullState: {
        syncEpoch: pulled.syncEpoch,
        cursors: pulled.cursors,
        needsBootstrap: false,
        needsRebase: false,
      },
      lastSyncedAt: syncedAt,
    };
    await dependencies.writeLocal(next, uid);
    return next;
  });
  return {
    data: next.data,
    metadata: next.metadata,
    summaryMeta: next.summaryMeta,
    pullState: next.pullState,
    lastSyncedAt: syncedAt,
    pending: next.outbox.length,
    accepted: pulled.outcomes.filter((item) => item.status === 'applied').length,
    replayed: pulled.outcomes.filter((item) => item.status === 'replayed').length,
    rejected: pulled.outcomes.filter((item) => item.status === 'rejected').length,
    collisions: 0,
    migratedLegacy: bootstrapped,
    pages,
    compacted,
    epochResets,
  };
};

export const pullCloudProductivity = async (
  uid: string,
  dependencies: SyncDependencies = defaultDependencies,
): Promise<CloudProductivity> => {
  if (dependencies === defaultDependencies)
    dependencies = {
      ...dependencies,
      requestSync: (request) => requestProductivitySync(request, uid),
    };
  const deviceId = await dependencies.getDeviceId();
  const pulled = await pullPages(
    deviceId,
    'bootstrap',
    null,
    emptyPullState().cursors,
    [],
    dependencies.requestSync,
  );
  const cloud = applyCloudChanges(EMPTY_PRODUCTIVITY_DATA, {}, pulled.changes, pulled.summary);
  return {
    ...cloud,
    pullState: {
      syncEpoch: pulled.syncEpoch,
      cursors: pulled.cursors,
      needsBootstrap: false,
      needsRebase: false,
    },
  };
};
