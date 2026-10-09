import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { useSuiContext } from '../useSuiContext';
import { buildDayPlan } from '../../model/dayPlan';
import type { SuiContextInput } from '../../model/suiContext';
import { dismissSuiBubble, loadSuiBubbleDay } from '../../services/suiBubbleStorage';
import type { AccountabilityProfile } from '@/features/accountability/public';
import type { Goal, TimelineItem } from '@/shared/types/models';

let mockFocused = true;
let mockProfileLoaded = true;
const mockProfile = {
  quietHours: { startMinute: 1320, endMinute: 420 },
  restDays: [] as AccountabilityProfile['restDays'],
};
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(
      () => (mockFocused ? callback() : undefined),
      [callback, mockFocused],
    ),
}));
jest.mock('@/features/accountability/public', () => ({
  ...jest.requireActual('../../../accountability/model/commitmentRules'),
  useAccountabilityStore: (selector: (state: object) => unknown) =>
    selector({ profile: mockProfile, stateLoaded: mockProfileLoaded }),
}));

const goals: Goal[] = Array.from({ length: 6 }, (_, i) => ({
  id: `g${i}`,
  title: `Proyecto ${i}`,
  deadline: '2026-10-07',
  progress: 0,
  completed: false,
  milestones: [],
  gravity: 'low',
  createdAt: '2026-10-01',
}));
const timelineItems: TimelineItem[] = goals.map((goal) => ({
  id: goal.id,
  originalId: goal.id,
  title: goal.title,
  origin: 'goal',
  date: '2026-10-07',
  completed: false,
}));
const now = new Date(2026, 9, 7, 10);
const base: SuiContextInput = {
  goals,
  habits: [],
  timelineItems,
  now,
  dayPlan: buildDayPlan({ goals, habits: [], energy: 'normal', availableTime: null, now }),
};
const settle = async () => {
  await act(async () => jest.advanceTimersByTime(350));
};

beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  useSettingsStore.setState({ contextualHomeEnabled: true });
  mockFocused = true;
  mockProfileLoaded = true;
  mockProfile.restDays = [];
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('agrupa cambios cercanos: una sola burbuja con conteo final', async () => {
  const screen = await renderHook((input: SuiContextInput) => useSuiContext(input, true), {
    initialProps: base,
  });
  expect(screen.result.current.context).toBeNull();
  await act(async () => jest.advanceTimersByTime(200));
  await screen.rerender({ ...base, timelineItems: timelineItems.slice(0, 5) });
  await act(async () => jest.advanceTimersByTime(349));
  expect(screen.result.current.context).toBeNull();
  await act(async () => jest.advanceTimersByTime(1));
  expect(screen.result.current.context).toMatchObject({
    kind: 'carga_alta',
    values: { pending: 5 },
  });
  expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual(['carga_alta']);
});

it.each([new Date(2026, 9, 7, 22), new Date(2026, 9, 7, 6, 59)])(
  'horas tranquilas ocultan carga sin permisos: %s',
  async (date) => {
    const screen = await renderHook(() => useSuiContext({ ...base, now: date }, true));
    await settle();
    expect(screen.result.current.context).toBeNull();
    expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual([]);
  },
);

it('descanso y off ocultan inmediatamente, incluso con alta carga', async () => {
  const screen = await renderHook(() => useSuiContext(base, true));
  await settle();
  expect(screen.result.current.context?.kind).toBe('carga_alta');
  mockProfile.restDays = ['wed'];
  await screen.rerender(undefined);
  expect(screen.result.current.context).toBeNull();
  mockProfile.restDays = [];
  await screen.rerender(undefined);
  await settle();
  await act(async () => useSettingsStore.getState().setContextualHomeEnabled(false));
  expect(screen.result.current.context).toBeNull();
});

it('foreground relee descarte; cambio de día local habilita de nuevo', async () => {
  let foreground: ((state: AppStateStatus) => void) | undefined;
  const remove = jest.fn();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, callback) => {
    foreground = callback;
    return { remove };
  });
  const screen = await renderHook((input: SuiContextInput) => useSuiContext(input, true), {
    initialProps: base,
  });
  await settle();
  expect(screen.result.current.context).toBeTruthy();
  await dismissSuiBubble('2026-10-07');
  await act(async () => foreground?.('active'));
  expect(screen.result.current.context).toBeNull();
  await screen.rerender({
    ...base,
    now: new Date(2026, 9, 8, 10),
    timelineItems: timelineItems.map((item) => ({ ...item, date: '2026-10-08' })),
  });
  await settle();
  expect(screen.result.current.context?.kind).toBe('carga_alta');
  await screen.unmount();
  expect(remove).toHaveBeenCalled();
});

it('sin foco ni datos hidratados no consume límite diario', async () => {
  mockFocused = false;
  const screen = await renderHook((loaded: boolean) => useSuiContext(base, loaded), {
    initialProps: true,
  });
  await settle();
  expect(screen.result.current.context).toBeNull();
  mockFocused = true;
  await screen.rerender(false);
  await settle();
  expect(screen.result.current.context).toBeNull();
  expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual([]);
});

it('espera perfil demorado antes de mostrar o consumir límite en día de descanso', async () => {
  mockProfileLoaded = false;
  const screen = await renderHook(() => useSuiContext(base, true));
  await settle();
  expect(screen.result.current.context).toBeNull();
  expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual([]);
  mockProfile.restDays = ['wed'];
  mockProfileLoaded = true;
  await screen.rerender(undefined);
  await settle();
  expect(screen.result.current.context).toBeNull();
  expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual([]);
});

it('off persistido demora en hidratar: no muestra ni consume antes de leer Ajustes', async () => {
  jest.spyOn(useSettingsStore.persist, 'hasHydrated').mockReturnValue(false);
  let finishHydration: (() => void) | undefined;
  const unsubscribe = jest.fn();
  jest.spyOn(useSettingsStore.persist, 'onFinishHydration').mockImplementation((listener) => {
    finishHydration = () => listener(useSettingsStore.getState());
    return unsubscribe;
  });
  const screen = await renderHook(() => useSuiContext(base, true));
  await settle();
  expect(screen.result.current.context).toBeNull();
  await act(async () => {
    useSettingsStore.getState().setContextualHomeEnabled(false);
    finishHydration?.();
  });
  await settle();
  expect(screen.result.current.context).toBeNull();
  expect((await loadSuiBubbleDay('2026-10-07')).shown).toEqual([]);
  await screen.unmount();
  expect(unsubscribe).toHaveBeenCalled();
});
