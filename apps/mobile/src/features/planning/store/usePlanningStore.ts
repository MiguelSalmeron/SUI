import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  emptyAdaptiveProfile,
  parseAdaptiveProfile,
  parsePlanningPreferences,
  retainLearningFacts,
  type AdaptiveProfile,
  type AdaptiveProfileSyncRequest,
  type AdaptiveProfileSyncResponse,
  type LearningFact,
  type PlanningPreferences,
} from '@sui/contracts';
import type { PlanningCheckIn, ScheduledBlock } from '../model/planner';

export interface PlanningState {
  owner: string | null;
  loaded: boolean;
  profile: AdaptiveProfile;
  base: AdaptiveProfile;
  pending: Partial<PlanningPreferences>;
  blocks: ScheduledBlock[];
  checkIn: PlanningCheckIn | null;
  undoBlocks: ScheduledBlock[] | null;
  changes: {
    id: string;
    before: string | null;
    after: string | null;
    reason: ScheduledBlock['reason'];
  }[];
  syncStatus: 'local' | 'pending' | 'syncing' | 'synced' | 'offline' | 'conflict';
  conflicts: (keyof PlanningPreferences)[];
  remote: AdaptiveProfile | null;
  resetPending: boolean;
  mutationId: string;
  importAvailable: boolean;
  storageError: boolean;
  switchOwner: (owner: string | null) => Promise<void>;
  updatePreferences: (patch: Partial<PlanningPreferences>) => boolean;
  setCheckIn: (value: PlanningCheckIn) => void;
  applyPlan: (blocks: ScheduledBlock[]) => void;
  setBlocks: (blocks: ScheduledBlock[]) => void;
  addFact: (fact: LearningFact) => void;
  resetLearning: () => void;
  resolveConflict: (local: boolean) => void;
  importGuest: (accept: boolean) => Promise<void>;
  retryStorage: () => void;
  clearOwner: (owner?: string | null) => Promise<void>;
}
const id = () => `p:${Date.now()}:${Math.random().toString(36).slice(2)}`;
const key = (owner: string) => `sui-planning-v1:${owner}`;
let serial: Promise<unknown> = Promise.resolve();
let switchVersion = 0;
const queue = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = serial.then(fn, fn);
  serial = next.catch(() => undefined);
  return next;
};
const initial = () => ({
  owner: null as string | null,
  loaded: false,
  profile: emptyAdaptiveProfile(),
  base: emptyAdaptiveProfile(),
  pending: {},
  blocks: [] as ScheduledBlock[],
  checkIn: null as PlanningCheckIn | null,
  undoBlocks: null as ScheduledBlock[] | null,
  changes: [] as PlanningState['changes'],
  syncStatus: 'local' as const,
  conflicts: [] as (keyof PlanningPreferences)[],
  remote: null,
  resetPending: false,
  mutationId: id(),
  importAvailable: false,
  storageError: false,
});
const persist = (): void => {
  const state = usePlanningStore.getState();
  if (!state.loaded || !state.owner) return;
  const owner = state.owner;
  const raw = JSON.stringify({
    schemaVersion: 1,
    profile: state.profile,
    base: state.base,
    pending: state.pending,
    blocks: state.blocks,
    checkIn: state.checkIn,
    resetPending: state.resetPending,
    mutationId: state.mutationId,
    importAvailable: state.importAvailable,
  });
  void queue(() => AsyncStorage.setItem(key(owner), raw))
    .then(() => {
      if (usePlanningStore.getState().owner === owner && usePlanningStore.getState().storageError)
        usePlanningStore.setState({ storageError: false });
    })
    .catch(() => {
      if (usePlanningStore.getState().owner === owner)
        usePlanningStore.setState({ storageError: true });
    });
};
export const usePlanningStore = create<PlanningState>((set, get) => ({
  ...initial(),
  switchOwner: async (owner) => {
    const version = ++switchVersion;
    set({ ...initial(), owner });
    if (!owner) return;
    try {
      const [raw, guest] = await queue(() =>
        Promise.all([
          AsyncStorage.getItem(key(owner)),
          owner === 'local' ? Promise.resolve(null) : AsyncStorage.getItem(key('local')),
        ]),
      );
      if (version !== switchVersion || get().owner !== owner) return;
      const saved = raw ? JSON.parse(raw) : null;
      const profile = parseAdaptiveProfile(saved?.profile) ?? emptyAdaptiveProfile();
      const base = parseAdaptiveProfile(saved?.base) ?? emptyAdaptiveProfile();
      const pending =
        saved?.pending &&
        typeof saved.pending === 'object' &&
        parsePlanningPreferences({ ...profile.preferences, ...saved.pending })
          ? saved.pending
          : {};
      const blocks: ScheduledBlock[] = Array.isArray(saved?.blocks)
        ? saved.blocks.filter(
            (block: ScheduledBlock) =>
              block &&
              typeof block.id === 'string' &&
              block.step &&
              typeof block.step.title === 'string' &&
              block.step.target &&
              ['goal', 'habit', 'milestone'].includes(block.step.target.kind) &&
              typeof block.occurrenceDate === 'string' &&
              typeof block.durationMinutes === 'number' &&
              block.durationMinutes >= 1 &&
              block.durationMinutes <= 180 &&
              ['scheduled', 'unscheduled', 'started', 'paused', 'completed'].includes(
                block.status,
              ) &&
              (block.startAt === null || Number.isFinite(Date.parse(block.startAt))) &&
              (block.endAt === null || Number.isFinite(Date.parse(block.endAt))),
          )
        : [];
      set({
        loaded: true,
        profile,
        base,
        pending,
        blocks,
        checkIn:
          saved?.checkIn &&
          typeof saved.checkIn.date === 'string' &&
          ['low', 'normal', 'high'].includes(saved.checkIn.energy) &&
          (saved.checkIn.availableMinutes === null ||
            Number.isFinite(saved.checkIn.availableMinutes))
            ? saved.checkIn
            : null,
        resetPending: saved?.resetPending === true,
        mutationId: typeof saved?.mutationId === 'string' ? saved.mutationId : id(),
        importAvailable: saved?.importAvailable === true || Boolean(guest && !raw),
        syncStatus: Object.keys(pending).length ? 'pending' : 'local',
      });
    } catch {
      if (version === switchVersion) set({ loaded: true, storageError: true });
    }
  },
  updatePreferences: (patch) => {
    const state = get();
    if (!state.loaded) return false;
    const preferences = parsePlanningPreferences({ ...state.profile.preferences, ...patch });
    if (!preferences) return false;
    set({
      profile: { ...state.profile, preferences },
      pending: { ...state.pending, ...patch },
      syncStatus: 'pending',
      mutationId: id(),
    });
    const changedPreference = ['durationMinutes', 'preferredPeriod', 'windows'].some(
      (key) =>
        JSON.stringify(state.profile.preferences[key as keyof PlanningPreferences]) !==
        JSON.stringify(preferences[key as keyof PlanningPreferences]),
    );
    if (
      changedPreference &&
      preferences.windows.length &&
      preferences.learningEnabled &&
      !state.resetPending
    ) {
      const now = new Date();
      get().addFact({
        id: id(),
        kind: 'corrected',
        occurredAt: now.toISOString(),
        localDate: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
        localHour: now.getHours(),
        durationMinutes: preferences.durationMinutes,
        subjectKind: 'free',
      });
    }
    persist();
    return true;
  },
  setCheckIn: (checkIn) => {
    if (!get().loaded) return;
    set({ checkIn });
    persist();
  },
  applyPlan: (blocks) => {
    const state = get();
    if (JSON.stringify(blocks) === JSON.stringify(state.blocks)) return;
    const previous = new Map(state.blocks.map((block) => [block.id, block]));
    const changes = blocks
      .filter(
        (block) => previous.has(block.id) && previous.get(block.id)?.startAt !== block.startAt,
      )
      .map((block) => ({
        id: block.id,
        before: previous.get(block.id)!.startAt,
        after: block.startAt,
        reason: block.reason,
      }));
    set({ blocks, ...(changes.length ? { undoBlocks: state.blocks, changes } : {}) });
    persist();
  },
  setBlocks: (blocks) => {
    set({ blocks });
    persist();
  },
  addFact: (fact) => {
    const state = get();
    if (!state.loaded || !state.profile.preferences.learningEnabled || state.resetPending) return;
    set({
      profile: {
        ...state.profile,
        facts: retainLearningFacts([...state.profile.facts, fact], Date.now()),
      },
      mutationId: id(),
      syncStatus: 'pending',
    });
    persist();
  },
  resetLearning: () => {
    const state = get();
    set({
      profile: {
        ...state.profile,
        facts: [],
        preferences: { ...state.profile.preferences, rejectedUntil: {} },
      },
      resetPending: true,
      pending: { ...state.pending, rejectedUntil: {} },
      mutationId: id(),
      syncStatus: 'pending',
    });
    persist();
  },
  resolveConflict: (local) => {
    const state = get();
    if (!state.remote) return;
    const patch = local ? state.pending : {};
    set({
      base: state.remote,
      profile: {
        ...state.remote,
        preferences: { ...state.remote.preferences, ...patch },
        facts: retainLearningFacts([...state.remote.facts, ...state.profile.facts], Date.now()),
      },
      pending: patch,
      remote: null,
      conflicts: [],
      syncStatus: 'pending',
      mutationId: id(),
    });
    persist();
  },
  importGuest: async (accept) => {
    const owner = get().owner;
    if (!owner || owner === 'local') return;
    let raw: string | null;
    let guest: AdaptiveProfile | null;
    try {
      raw = await queue(() => AsyncStorage.getItem(key('local')));
      guest = raw ? parseAdaptiveProfile(JSON.parse(raw)?.profile) : null;
    } catch {
      if (get().owner === owner) set({ storageError: true });
      return;
    }
    if (get().owner !== owner) return;
    if (accept && guest) {
      const state = get();
      const patch = guest.preferences;
      set({
        profile: {
          ...state.profile,
          preferences: patch,
          facts: retainLearningFacts([...state.profile.facts, ...guest.facts], Date.now()),
        },
        pending: patch,
        mutationId: id(),
        syncStatus: 'pending',
      });
    }
    set({ importAvailable: false });
    persist();
  },
  retryStorage: () => persist(),
  clearOwner: async (requested) => {
    const owner = requested === undefined ? get().owner : requested;
    if (get().owner === owner) {
      ++switchVersion;
      set({ ...initial(), owner, loaded: Boolean(owner) });
    }
    if (owner) await queue(() => AsyncStorage.removeItem(key(owner)));
  },
}));
export function makeProfileSyncRequest(): AdaptiveProfileSyncRequest {
  const state = usePlanningStore.getState();
  return {
    mutationId: state.mutationId,
    baseRevision: state.base.revision,
    generation: state.base.generation,
    basePreferences: state.base.preferences,
    patch: state.pending,
    facts: state.resetPending ? [] : state.profile.facts,
    reset: state.resetPending,
  };
}
export function applyProfileSyncResponse(
  response: AdaptiveProfileSyncResponse,
  request: AdaptiveProfileSyncRequest,
  owner: string,
): void {
  const state = usePlanningStore.getState();
  if (state.owner !== owner || !state.loaded) return;
  if (response.conflicts.length) {
    usePlanningStore.setState({
      syncStatus: 'conflict',
      conflicts: response.conflicts,
      remote: response.profile,
    });
    return;
  }
  const unchanged = state.mutationId === request.mutationId;
  const patch = response.generationChanged ? {} : unchanged ? {} : state.pending;
  const facts =
    response.generationChanged || request.reset
      ? response.profile.facts
      : retainLearningFacts([...response.profile.facts, ...state.profile.facts], Date.now());
  usePlanningStore.setState({
    base: response.profile,
    profile: {
      ...response.profile,
      preferences: { ...response.profile.preferences, ...patch },
      facts,
    },
    pending: patch,
    resetPending: response.generationChanged || unchanged ? false : state.resetPending,
    syncStatus: unchanged ? 'synced' : 'pending',
    mutationId: state.mutationId,
  });
  persist();
}
