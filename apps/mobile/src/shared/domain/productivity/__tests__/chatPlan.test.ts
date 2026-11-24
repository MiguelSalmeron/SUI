jest.mock('@/shared/infrastructure/firebase/firebase', () => ({ auth: { currentUser: null } }));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));
jest.mock('@/shared/account/useIntroStore', () => ({
  useIntroStore: { getState: () => ({ syncEnabled: false }) },
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from '@/shared/infrastructure/firebase/firebase';
import { useProductivityStore } from '../store/useProductivityStore';
import { applyChatPlan } from '../store/applyChatPlan';
import { productivityRuntime } from '../store/productivityRuntime';
import { localDateKey } from '../model/homeStorage';
import {
  loadLocalProductivity,
  replaceLocalProductivity,
} from '../persistence/productivityRepository';
import type { ApplyChatPlanInput } from '../model/chatPlan';

const input = (): ApplyChatPlanInput => ({
  owner: null,
  operationId: 'operacion-1',
  destination: { kind: 'new', deadline: '2099-12-01' },
  proposal: {
    title: 'Preparar demo',
    milestones: [1, 2, 3].map((n) => ({
      id: `p${n}`,
      title: `Paso ${n}`,
      estimatedMinutes: n * 5,
    })),
  },
});
const data = { goals: [], habits: [], weeklyHistory: [], streakCount: 0, totalXp: 0 };
const store = useProductivityStore;
const setOwner = (uid: string | null) => {
  (auth as unknown as { currentUser: { uid: string } | null }).currentUser = uid ? { uid } : null;
  productivityRuntime.loadedForUid = uid;
};

beforeEach(async () => {
  (AsyncStorage as unknown as { __reset: () => void }).__reset();
  setOwner(null);
  store.setState({ ...data, streak: 0, stateLoaded: true, localLoaded: true, syncStatus: 'local' });
  await replaceLocalProductivity(data);
});

test('crea meta e hitos en escritura durable; importancia baja, sin espejo, hoy y vencimiento', async () => {
  const result = await applyChatPlan(input());
  const persisted = await loadLocalProductivity();
  const goal = persisted.data.goals[0];
  expect(goal).toMatchObject({
    id: result.goalId,
    title: 'Preparar demo',
    gravity: 'low',
    mirrorToGoogle: false,
    impactDays: [localDateKey(), '2099-12-01'],
  });
  expect(goal.milestones.map((step) => step.id)).toEqual(result.milestoneIds);
  expect(goal.milestones.map((step) => step.estimatedMinutes)).toEqual([5, 10, 15]);
  expect(result.firstStepMinutes).toBe(5);
});

test('anexa lote conservando fecha, configuración e hitos completados; recalcula progreso', async () => {
  const id = store.getState().addGoal({
    title: 'Existente',
    deadline: '2026-01-01',
    gravity: 'high',
    milestones: ['Hecho'],
    mirrorToGoogle: true,
  })!;
  store.getState().toggleMilestone(id, store.getState().goals[0].milestones[0].id);
  store.setState((state) => ({
    goals: state.goals.map((goal) => ({ ...goal, completed: false })),
  }));
  const previous = store.getState().goals[0];
  const result = await applyChatPlan({ ...input(), destination: { kind: 'existing', goalId: id } });
  expect(store.getState().goals[0]).toMatchObject({
    deadline: previous.deadline,
    gravity: previous.gravity,
    mirrorToGoogle: true,
    impactDays: previous.impactDays,
    progress: 25,
  });
  expect(store.getState().goals[0].milestones[0]).toEqual(previous.milestones[0]);
  expect(result.milestoneIds).toHaveLength(3);
  expect((await loadLocalProductivity()).data.goals[0].milestones).toHaveLength(4);
});

test('rechaza destino borrado/completado y fecha ausente sin cambiar datos', async () => {
  await expect(
    applyChatPlan({ ...input(), destination: { kind: 'existing', goalId: 'borrada' } }),
  ).rejects.toThrow('invalid-destination');
  await expect(
    applyChatPlan({ ...input(), destination: { kind: 'new', deadline: '' } }),
  ).rejects.toThrow('invalid-date');
  const id = store.getState().addGoal({ title: 'Terminada', deadline: '2099-12-01' })!;
  store.getState().toggleGoal(id);
  await expect(
    applyChatPlan({ ...input(), destination: { kind: 'existing', goalId: id } }),
  ).rejects.toThrow('invalid-destination');
  expect(store.getState().goals[0].milestones).toEqual([]);
});

test('doble toque, reinicio y reintento conservan IDs y cantidades', async () => {
  const [first, second] = await Promise.all([applyChatPlan(input()), applyChatPlan(input())]);
  expect(second).toEqual(first);
  const envelope = await loadLocalProductivity();
  store.setState({ goals: envelope.data.goals });
  expect(await applyChatPlan(input())).toEqual(first);
  expect((await loadLocalProductivity()).data.goals).toHaveLength(1);
  expect(store.getState().goals[0].milestones).toHaveLength(3);
});

test('fallo de disco revierte lote y permite reintentar misma operación', async () => {
  (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(new Error('disco lleno'));
  await expect(applyChatPlan(input())).rejects.toThrow('disco lleno');
  expect(store.getState().goals).toEqual([]);
  expect((await loadLocalProductivity()).data.goals).toEqual([]);
  await applyChatPlan(input());
  expect((await loadLocalProductivity()).data.goals).toHaveLength(1);
});

test('cambio de cuenta rechaza acciones pendientes y resultado en vuelo', async () => {
  await expect(applyChatPlan({ ...input(), owner: 'anterior' })).rejects.toThrow('owner-changed');
  const write = AsyncStorage.setItem;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  (write as jest.Mock).mockImplementationOnce(async () => {
    entered();
    await gate;
  });
  const operation = applyChatPlan(input());
  await started;
  setOwner('otra');
  store.setState({ goals: [] });
  release();
  await expect(operation).rejects.toThrow('owner-changed');
  expect(store.getState().goals).toEqual([]);
});

test('guardado en curso se serializa; cambios posteriores no desaparecen', async () => {
  const apply = applyChatPlan(input());
  const save = store.getState().saveState();
  await Promise.all([apply, save]);
  const id = store.getState().addGoal({ title: 'Concurrente', deadline: '2099-12-02' });
  await store.getState().saveState();
  const loaded = await loadLocalProductivity();
  expect(loaded.data.goals).toHaveLength(2);
  expect(loaded.data.goals.some((goal) => goal.id === id)).toBe(true);
});
