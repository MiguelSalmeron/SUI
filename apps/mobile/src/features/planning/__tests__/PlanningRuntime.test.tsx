import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type AdaptiveProfileSyncRequest } from '@sui/contracts';
import { usePlanningRuntime } from '../hooks/usePlanningRuntime';
import { usePlanningStore } from '../store/usePlanningStore';
import { requestProfileSync } from '../services/profileApi';
import { usePomodoroStore } from '@/features/pomodoro/public';
import { PlanningCalendarContext } from '@/shared/infrastructure/calendar/planningCalendar';
const mockGoal = {
  id: 'g',
  title: 'Estudiar',
  deadline: '2026-10-10',
  completed: false,
  progress: 0,
  milestones: [],
  gravity: 'low',
  createdAt: '2026-10-01',
};
const mockProductivity = { goals: [mockGoal], habits: [], localLoaded: true };
jest.mock('@/shared/config/product', () => ({
  PRODUCT_CONFIG: { adaptivePlanningEnabled: true, accountabilityEnabled: false },
}));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));
jest.mock('@/features/accountability/public', () => ({ reconcileAccountability: jest.fn() }));
jest.mock('@/features/pomodoro/public', () =>
  jest.requireActual('@/features/pomodoro/store/usePomodoroStore'),
);
jest.mock('@/shared/domain/productivity/public', () => ({
  localDateKey: jest.requireActual('@/shared/domain/productivity/pure').localDateKey,
  useProductivityStore: (selector: (value: object) => unknown) => selector(mockProductivity),
}));
jest.mock('../services/profileApi', () => ({
  requestProfileSync: jest.fn(async (request: AdaptiveProfileSyncRequest) => ({
    profile: {
      ...jest.requireActual('@sui/contracts').emptyAdaptiveProfile(),
      revision: request.baseRevision + 1,
      generation: request.generation,
      preferences: { ...request.basePreferences, ...request.patch },
      facts: request.facts,
    },
    conflicts: [],
    generationChanged: false,
  })),
}));
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  jest.setSystemTime(new Date(2026, 9, 9, 8));
  Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true });
  await AsyncStorage.clear();
  await usePlanningStore.getState().switchOwner('account');
  usePlanningStore.getState().updatePreferences({
    enabled: true,
    windows: [{ day: 'fri', startMinute: 540, endMinute: 720 }],
  });
  usePomodoroStore.setState({
    running: false,
    sessionId: null,
    sessionOwner: null,
    focusTarget: null,
    secondsLeft: 1500,
    sessionMinutes: null,
  });
  jest.mocked(requestProfileSync).mockClear();
});
afterEach(() => jest.useRealTimers());
it('motor y sync montan sin bucle de requests; tick conserva posiciones', async () => {
  const hook = await renderHook(() => usePlanningRuntime('account', true, false));
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
    await Promise.resolve();
  });
  expect(usePlanningStore.getState().blocks[0]?.startAt).toBeTruthy();
  expect(requestProfileSync).toHaveBeenCalledTimes(1);
  const first = usePlanningStore.getState().blocks[0]?.startAt;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(60000);
    await Promise.resolve();
  });
  expect(requestProfileSync).toHaveBeenCalledTimes(1);
  expect(usePlanningStore.getState().blocks[0]?.startAt).toBe(first);
  await act(async () => {
    usePlanningStore.getState().updatePreferences({ chatContextEnabled: false });
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(800);
  });
  expect(requestProfileSync).toHaveBeenCalledTimes(2);
  expect(jest.mocked(requestProfileSync).mock.calls[1][0].patch).toMatchObject({
    chatContextEnabled: false,
  });
  await hook.unmount();
}, 30000);
it('sesión registra dueño y hechos; cuenta distinta no hereda finalización', async () => {
  const hook = await renderHook(() => usePlanningRuntime('account', false, false));
  await act(async () => {
    await Promise.resolve();
    await jest.advanceTimersByTimeAsync(500);
  });
  await act(async () => {
    usePomodoroStore.getState().setFocusTarget({ kind: 'goal', goalId: 'g' }, 25);
    usePomodoroStore.getState().start();
  });
  expect(usePomodoroStore.getState().sessionOwner).toBe('account');
  expect(usePlanningStore.getState().blocks[0]?.status).toBe('started');
  await act(async () => {
    await usePlanningStore.getState().switchOwner('other');
  });
  await act(async () => {
    usePomodoroStore.getState().completeSession();
  });
  expect(usePlanningStore.getState().profile.facts).toEqual([]);
  await hook.unmount();
}, 30000);

it('fallo de calendario suspende motor aunque snapshot tenga pocos minutos', async () => {
  const hook = await renderHook(() => usePlanningRuntime('account', false, false), {
    wrapper: ({ children }) => (
      <PlanningCalendarContext.Provider
        value={{
          data: [],
          lastSyncedAt: Date.now() - 60000,
          status: 'offline',
          sync: async () => false,
        }}
      >
        {children}
      </PlanningCalendarContext.Provider>
    ),
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  expect(usePlanningStore.getState().blocks).toEqual([]);
  await hook.unmount();
}, 30000);
