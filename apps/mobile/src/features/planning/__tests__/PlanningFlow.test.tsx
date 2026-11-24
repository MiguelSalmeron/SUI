import { act, fireEvent, render } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TranslationKey } from '@/shared/i18n/translations';
import { usePlanningStore } from '../store/usePlanningStore';
import { PlanningSettingsScreen } from '../screens/PlanningSettingsScreen';
import { PlanningPanel } from '../components/PlanningPanel';
import { buildAdaptivePlan } from '../model/planner';
import type { Goal } from '@/shared/types/models';
const mockNavigate = jest.fn();
const mockGoal: Goal = {
  id: 'g',
  title: 'Estudiar',
  deadline: '2026-10-10',
  gravity: 'low',
  progress: 0,
  milestones: [],
  completed: false,
  createdAt: '2026-10-01',
};
const mockProductivity = { goals: [mockGoal], habits: [] };
jest.mock('@/shared/config/product', () => ({ PRODUCT_CONFIG: { adaptivePlanningEnabled: true } }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock('@/shared/observability/telemetry', () => ({ recordTelemetry: jest.fn() }));
jest.mock('@/shared/domain/productivity/public', () => ({
  localDateKey: jest.requireActual('@/shared/domain/productivity/pure').localDateKey,
  useProductivityStore: Object.assign(
    (selector: (value: object) => unknown) => selector(mockProductivity),
    { getState: () => mockProductivity },
  ),
}));
jest.mock('@/features/pomodoro/public', () => ({
  hasActivePomodoroSession: () => false,
  usePomodoroStore: { getState: () => ({ setFocusTarget: jest.fn() }) },
}));
jest.mock('@/shared/theme/theme', () => ({
  SPACING: { xs: 4, sm: 8, md: 16, lg: 24 },
  SCREEN_CONTENT_BOTTOM_PADDING: 40,
  SCREEN_MAX_CONTENT_WIDTH: 560,
  useAppTheme: () => ({
    ...jest.requireActual('@/shared/theme/appTheme').lightTheme,
    colors: {
      primary: '#123',
      background: '#fff',
      onSurface: '#123',
      onSurfaceVariant: '#345',
      outline: '#456',
      error: '#a00',
      surfaceContainerHigh: '#eee',
    },
    type: { titleLg: {}, titleMd: {}, bodyMd: {}, bodySm: {}, labelMd: {} },
    radius: { ...jest.requireActual('@/shared/theme/appTheme').lightTheme.radius, sm: 8, md: 12 },
  }),
}));
jest.mock('@/shared/ui/ConfirmModal', () => ({ ConfirmModal: () => null }));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({
    locale: 'es',
    t: (key: TranslationKey, params?: Record<string, string | number>) =>
      Object.entries(params ?? {}).reduce<string>(
        (text, [name, value]) => text.replace(`{${name}}`, String(value)),
        jest.requireActual('@/shared/i18n/translations').translations.es[key],
      ),
  }),
}));
beforeEach(async () => {
  jest.useFakeTimers({
    doNotFake: [
      'queueMicrotask',
      'nextTick',
      'setImmediate',
      'clearImmediate',
      'setTimeout',
      'clearTimeout',
    ],
  });
  jest.setSystemTime(new Date(2026, 9, 9, 8));
  await AsyncStorage.clear();
  await usePlanningStore.getState().switchOwner('local');
  mockNavigate.mockClear();
});
afterEach(() => jest.useRealTimers());
it('configuración exige vista previa antes de activar', async () => {
  const view = await render(<PlanningSettingsScreen />);
  await fireEvent.press(view.getByText('Activar este plan'));
  expect(usePlanningStore.getState().profile.preferences.enabled).toBe(false);
  await fireEvent(view.getByLabelText('Viernes'), 'valueChange', true);
  await fireEvent.press(view.getByText('Ver plan antes de activar'));
  expect(view.getByText('Vista previa · hoy y próximos 7 días')).toBeTruthy();
  await fireEvent.press(view.getByText('Activar este plan'));
  expect(usePlanningStore.getState().profile.preferences.enabled).toBe(true);
}, 30000);
it('bloques muestran hora real; iniciar conserva duración del bloque', async () => {
  const prefs = {
    ...usePlanningStore.getState().profile.preferences,
    enabled: true,
    windows: [{ day: 'fri' as const, startMinute: 540, endMinute: 720 }],
  };
  await act(() => {
    usePlanningStore.getState().updatePreferences(prefs);
    usePlanningStore.getState().setBlocks(
      buildAdaptivePlan({
        ...mockProductivity,
        preferences: prefs,
        events: [],
        previous: [],
        now: new Date(),
        activeTarget: null,
        checkIn: null,
      }),
    );
  });
  const view = await render(<PlanningPanel />);
  expect(view.getByText('Estudiar')).toBeTruthy();
  await fireEvent.press(view.getByText('Empezar'));
  expect(mockNavigate).toHaveBeenCalledWith('Pomodoro', {
    target: { kind: 'goal', goalId: 'g' },
    sessionMinutes: 25,
  });
  await fireEvent.press(view.getByText('Fijar horario'));
  expect(usePlanningStore.getState().blocks[0]?.fixed).toBe(true);
});
