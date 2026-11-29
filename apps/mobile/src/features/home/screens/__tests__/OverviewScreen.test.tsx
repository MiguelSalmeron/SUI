jest.mock('@/features/planning/public', () => ({
  PlanningPanel: () => null,
  usePlanningStore: Object.assign(
    () => ({ loaded: false, profile: { preferences: { enabled: false } } }),
    {
      getState: () => ({ loaded: false, owner: null, clearOwner: jest.fn(async () => undefined) }),
    },
  ),
  blocksForDate: () => [],
  makePlanningContext: jest.fn(),
  // Doble del check-in del día: por defecto "sin check-in"; el test de
  // recorte ajusta el retorno para cablear la ventana del plan.
  checkInForToday: jest.fn(() => null),
  restrictBlocksToAvailableMinutes: (blocks: unknown[]) => blocks,
}));
import { act, fireEvent, render, within } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { useIntroStore } from '@/shared/account/useIntroStore';
import { localDateKey } from '@/shared/domain/productivity/pure';
import type { Goal, Habit } from '@/shared/types/models';

const mockPomodoro = {
  running: false,
  setFocusTarget: jest.fn(),
  minutes: 25,
  sessionMinutes: null as number | null,
  secondsLeft: 1500,
};

// La tarjeta real basta aquí; el barrel completo arrastra el motor y
// expo-notifications (ESM) fuera del alcance de jest. Del store sólo se usa
// `getState` al enfocar y el selector de `minutes` para el plan, así que
// alcanza con un doble chiquito que atienda ambas formas.
jest.mock('@/features/pomodoro/public', () => {
  const { PomodoroCard } = jest.requireActual('../../../pomodoro/components/PomodoroCard');
  const usePomodoroStore = Object.assign(
    (selector: (state: typeof mockPomodoro) => unknown) => selector(mockPomodoro),
    { getState: () => mockPomodoro },
  );
  const { hasActivePomodoroSession } = jest.requireActual(
    '../../../pomodoro/store/usePomodoroStore',
  );
  return { PomodoroCard, usePomodoroStore, hasActivePomodoroSession };
});

const mockNavigation = { navigate: jest.fn() };
const mockState = {
  localLoaded: true,
  goals: [] as Goal[],
  habits: [] as Habit[],
  streak: 0,
  totalXp: 0,
  lastCompletedDate: undefined as string | undefined,
  toggleHabit: jest.fn(),
  toggleGoal: jest.fn(),
  isSeeded: jest.fn((_id: string) => false),
  personalizeSeeded: jest.fn(),
  dismissSeeded: jest.fn(),
};

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
  useNavigation: () => mockNavigation,
}));
jest.mock('@/features/chat/public', () => ({
  saveChatDraft: jest.requireActual('../../../chat/services/chatDraft').saveChatDraft,
}));
jest.mock('@/features/accountability/public', () => ({
  ...jest.requireActual('../../../accountability/model/commitmentRules'),
  useAccountabilityStore: (selector: (state: object) => unknown) =>
    selector({
      stateLoaded: true,
      profile: { quietHours: { startMinute: 1320, endMinute: 420 }, restDays: [] },
    }),
}));
jest.mock('@/features/calendar/public', () => ({
  buildUnifiedTimeline: () => [],
  loadCachedGoogleEvents: () => Promise.resolve([]),
}));
jest.mock('@/shared/domain/productivity/public', () => ({
  localDateKey: () => '2026-09-01',
  useProductivityStore: (selector: (state: typeof mockState) => unknown) => selector(mockState),
}));
jest.mock('@/shared/i18n/i18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: Record<string, string | number>) =>
      values ? `${key}|${Object.values(values).join(',')}` : key,
    formatDate: () => 'martes, 1 de septiembre',
  }),
}));
jest.mock('@/shared/theme/theme', () => {
  const colors = new Proxy({}, { get: () => '#000' });
  const radius = new Proxy({}, { get: () => 8 });
  const type = new Proxy({}, { get: () => ({}) });
  return {
    SCREEN_CONTENT_BOTTOM_PADDING: 80,
    SCREEN_MAX_CONTENT_WIDTH: 560,
    SPACING: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
    useAppTheme: () => ({ colors, radius, type, elevation: { soft: {} }, scheme: 'light' }),
  };
});
jest.mock('@/shared/ui/Ionicons', () => ({
  Ionicons: Object.assign(() => null, { glyphMap: {} }),
}));
jest.mock('@/shared/ui/Skeleton', () => ({ Skeleton: () => null }));
jest.mock('@/shared/ui/SuiDoodle', () => ({ SuiDoodle: () => null }));

import { OverviewScreen } from '../OverviewScreen';
import * as dayPlan from '../../model/dayPlan';

describe('OverviewScreen vacío', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    useIntroStore.getState().resetIntro();
    mockState.isSeeded.mockReturnValue(false);
    mockState.goals = [];
    mockState.habits = [];
    // Deja terminar la hidratación asíncrona del store de Pomodoro.
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  it('muestra fecha y dos CTA; oculta analítica, agenda y Pomodoro', async () => {
    const screen = await render(<OverviewScreen />);

    expect(screen.getByText('Martes, 1 de septiembre')).toBeTruthy();
    expect(screen.getByText('home.emptyTitle')).toBeTruthy();
    expect(screen.getByText('home.firstGoal')).toBeTruthy();
    expect(screen.getByText('home.firstHabit')).toBeTruthy();
    expect(screen.queryByText('home.next')).toBeNull();
    expect(screen.queryByText('home.dailyProgress')).toBeNull();
    expect(screen.queryByText('home.agenda')).toBeNull();
    expect(screen.queryByTestId('pomodoro-card')).toBeNull();
    expect(screen.queryByTestId('sui-bubble')).toBeNull();
  });

  it('muestra la tarjeta Pomodoro con datos y abre la sesión', async () => {
    mockState.goals = [
      { id: 'goal-1', title: 'Entregar', completed: false, milestones: [] } as never,
    ];

    const screen = await render(<OverviewScreen />);

    const card = screen.getByTestId('pomodoro-card');
    expect(card).toBeTruthy();
    await fireEvent.press(card);
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro');
  });

  it('abre creación desde CTA', async () => {
    const screen = await render(<OverviewScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'home.firstGoal' }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Goals', { create: true });
  });

  it.each([
    ['goal', 'home.firstGoal', 'Goals', { create: true }],
    ['habit', 'home.firstHabit', 'Habits', { create: true }],
    ['agenda', 'home.firstRun.agendaAction', 'Calendar', { today: true }],
  ] as const)(
    'orienta la primera acción según intención %s',
    async (intention, label, route, params) => {
      useIntroStore.getState().setUserIntention(intention);
      const screen = await render(<OverviewScreen />);
      await fireEvent.press(screen.getByRole('button', { name: label }));
      expect(mockNavigation.navigate).toHaveBeenCalledWith(route, params);
    },
  );

  it('abre el hábito de ejemplo conservándolo hasta guardar', async () => {
    useIntroStore.getState().setUserIntention('habit');
    mockState.habits = [
      { id: 'example-habit', title: 'Leer', completedDates: [] } as unknown as Habit,
    ];
    mockState.isSeeded.mockImplementation((id) => id === 'example-habit');
    const screen = await render(<OverviewScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'home.firstRun.editExample' }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Habits', {
      editId: 'example-habit',
      returnTo: 'Overview',
    });
    expect(mockState.personalizeSeeded).not.toHaveBeenCalled();
  });
});

describe('OverviewScreen con plan del día', () => {
  // Sólo se congela `Date`: los timers reales siguen para que el render
  // asíncrono y la hidratación de Pomodoro terminen como en la app.
  const now = new Date(2026, 9, 4, 10, 0);
  const dayIn = (days: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + days);
    return localDateKey(date);
  };
  const goal = (overrides: Partial<Goal>): Goal => ({
    id: 'g',
    title: 'Meta',
    deadline: dayIn(30),
    progress: 0,
    milestones: [],
    completed: false,
    gravity: 'low',
    createdAt: '2026-10-01',
    ...overrides,
  });
  const habit = (overrides: Partial<Habit>): Habit => ({
    id: 'h',
    title: 'Hábito',
    completed: false,
    frequency: 'daily',
    streak: 0,
    createdAt: '2026-10-01',
    ...overrides,
  });
  // Cuatro candidatos para comprobar que el tope de 3 lo respeta la pantalla.
  const fullDay = () => {
    mockState.goals = [
      goal({
        id: 'g-a',
        title: 'Preparar demo',
        deadline: dayIn(1),
        milestones: [{ id: 'm1', title: 'Definir alcance', completed: false }],
      }),
      goal({ id: 'g-b', title: 'Entregar informe', deadline: dayIn(3) }),
      goal({
        id: 'g-c',
        title: 'Aprender guitarra',
        milestones: [{ id: 'm9', title: 'Comprar cuerdas', completed: false }],
      }),
    ];
    mockState.habits = [habit({ id: 'h1', title: 'Leer' })];
  };

  beforeEach(async () => {
    jest.useFakeTimers({
      now,
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'clearImmediate',
        'nextTick',
        'queueMicrotask',
      ],
    });
    jest.clearAllMocks();
    mockPomodoro.running = false;
    mockPomodoro.minutes = 25;
    mockPomodoro.sessionMinutes = null;
    mockPomodoro.secondsLeft = 1500;
    mockState.lastCompletedDate = undefined;
    await AsyncStorage.clear();
    useSettingsStore.setState({ contextualHomeEnabled: true });
    fullDay();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('una burbuja abre chat con draft persistido y foco; descarte sobrevive remontaje', async () => {
    const screen = await render(<OverviewScreen />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.getAllByTestId('sui-bubble')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('sui-bubble-open'));
    expect(await AsyncStorage.getItem('sui-chat-draft-v1')).toContain(
      'home.bubble.draft.oportunidad',
    );
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Chat', { focusInput: true });
    await fireEvent.press(screen.getByTestId('sui-bubble-dismiss'));
    expect(screen.queryByTestId('sui-bubble')).toBeNull();
    await screen.unmount();
    const remounted = await render(<OverviewScreen />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(remounted.queryByTestId('sui-bubble')).toBeNull();
  });

  it('off oculta burbuja inmediatamente sin tocar notificaciones', async () => {
    const screen = await render(<OverviewScreen />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400));
    });
    expect(screen.getByTestId('sui-bubble')).toBeTruthy();
    const notifications = useSettingsStore.getState().notificationsEnabled;
    await act(async () => useSettingsStore.getState().setContextualHomeEnabled(false));
    expect(screen.queryByTestId('sui-bubble')).toBeNull();
    expect(useSettingsStore.getState().notificationsEnabled).toBe(notifications);
  });

  it('muestra hasta 3 pasos en el orden de buildDayPlan, con origen y vencimiento', async () => {
    const screen = await render(<OverviewScreen />);

    const steps = screen.getAllByTestId('today-plan-step');
    expect(steps).toHaveLength(3);
    expect(within(steps[0]!).getByText('Definir alcance')).toBeTruthy();
    expect(within(steps[1]!).getByText('Leer')).toBeTruthy();
    expect(within(steps[2]!).getByText('Entregar informe')).toBeTruthy();
    expect(screen.queryByText('Comprar cuerdas')).toBeNull();

    expect(within(steps[0]!).getByText('home.plan.origin.milestone|Preparar demo')).toBeTruthy();
    expect(within(steps[1]!).getByText('home.habit')).toBeTruthy();
    expect(within(steps[2]!).getByText('home.goal')).toBeTruthy();

    expect(screen.getByTestId('today-plan-reason-milestone:g-a:m1').props.children).toBe(
      'home.plan.reason.dueTomorrow',
    );
    expect(screen.getByTestId('today-plan-reason-goal:g-b').props.children).toBe(
      'home.plan.reason.dueSoon|3',
    );
    expect(screen.getByTestId('today-plan-reason-habit:h1').props.children).toBe(
      'home.plan.reason.habitToday',
    );
    expect(screen.queryByText('home.next')).toBeNull();
  });

  it('Enfocar fija el primer paso como objetivo y abre Pomodoro con él', async () => {
    const screen = await render(<OverviewScreen />);

    await fireEvent.press(screen.getByTestId('today-plan-focus'));

    const target = { kind: 'milestone', goalId: 'g-a', milestoneId: 'm1' };
    expect(mockPomodoro.setFocusTarget).toHaveBeenCalledWith(target, 25);
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro', {
      target,
      sessionMinutes: 25,
    });
  });

  it('el plan muestra su bloque contextual aunque la preferencia global sea distinta', async () => {
    mockPomodoro.minutes = 1;
    const screen = await render(<OverviewScreen />);

    expect(screen.getByText('home.plan.focus · home.plan.minutes|25')).toBeTruthy();
    expect(screen.queryByText('home.plan.focus · home.plan.minutes|1')).toBeNull();
    expect(screen.getByTestId('today-plan-focus').props.accessibilityLabel).toBe(
      'home.plan.focusA11y|Definir alcance,25',
    );
  });

  it('un paso de 10 minutos anuncia y envía 10 sin cambiar la preferencia', async () => {
    const target = { kind: 'habit', habitId: 'h1' } as const;
    const planSpy = jest.spyOn(dayPlan, 'buildDayPlan').mockReturnValue([
      {
        id: 'habit:h1',
        target,
        title: 'Leer',
        blockMinutes: 10,
        reasonKey: 'home.plan.reason.habitToday',
      },
    ]);
    try {
      const screen = await render(<OverviewScreen />);
      expect(screen.getByText('home.plan.focus · home.plan.minutes|10')).toBeTruthy();
      expect(screen.getByTestId('today-plan-focus').props.accessibilityLabel).toBe(
        'home.plan.focusA11y|Leer,10',
      );
      await fireEvent.press(screen.getByTestId('today-plan-focus'));
      expect(mockPomodoro.setFocusTarget).toHaveBeenCalledWith(target, 10);
      expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro', {
        target,
        sessionMinutes: 10,
      });
      expect(mockPomodoro.minutes).toBe(25);
    } finally {
      planSpy.mockRestore();
    }
  });

  it('Enfocar retoma una sesión pausada sin reemplazar duración ni objetivo', async () => {
    mockPomodoro.sessionMinutes = 10;
    mockPomodoro.secondsLeft = 400;
    const screen = await render(<OverviewScreen />);
    await fireEvent.press(screen.getByTestId('today-plan-focus'));
    expect(mockPomodoro.setFocusTarget).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro');
  });

  it('con una sesión corriendo no le cambia el objetivo, sólo abre Pomodoro', async () => {
    mockPomodoro.running = true;
    const screen = await render(<OverviewScreen />);

    await fireEvent.press(screen.getByTestId('today-plan-focus'));

    expect(mockPomodoro.setFocusTarget).not.toHaveBeenCalled();
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro');
  });

  it('tocar un paso abre su edición y regresa a Inicio', async () => {
    const screen = await render(<OverviewScreen />);

    await fireEvent.press(screen.getByText('Leer'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Habits', {
      editId: 'h1',
      returnTo: 'Overview',
    });
    await fireEvent.press(screen.getByText('Definir alcance'));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Goals', {
      editId: 'g-a',
      returnTo: 'Overview',
    });
  });

  it('sin plan muestra un vacío con salida concreta, no el de primera vez', async () => {
    mockState.goals = [goal({ id: 'g-done', completed: true })];
    mockState.habits = [habit({ id: 'h-done', completed: true })];
    const screen = await render(<OverviewScreen />);

    expect(screen.getByTestId('today-plan-empty')).toBeTruthy();
    expect(screen.getByText('home.plan.emptyTitle')).toBeTruthy();
    expect(screen.queryByTestId('today-plan-focus')).toBeNull();
    expect(screen.queryByText('home.emptyTitle')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'home.plan.emptyGoal' }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Goals', { create: true });
    await fireEvent.press(screen.getByRole('button', { name: 'home.plan.emptyFocus' }));
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro');
  });

  // Va de último: el descarte del aviso vive a nivel de módulo durante la sesión.
  it('el aviso de regreso arranca el primer paso del plan', async () => {
    mockState.lastCompletedDate = dayIn(-5);
    const screen = await render(<OverviewScreen />);

    await fireEvent.press(screen.getByRole('button', { name: 'settings.resumeNudge.start' }));

    const target = { kind: 'milestone', goalId: 'g-a', milestoneId: 'm1' };
    expect(mockPomodoro.setFocusTarget).toHaveBeenCalledWith(target, 25);
    expect(mockNavigation.navigate).toHaveBeenCalledWith('Pomodoro', {
      target,
      sessionMinutes: 25,
    });
  });

  it('el check-in del día recorta el plan; declarar cero minutos lo deja vacío', async () => {
    const helpers = jest.requireMock('@/features/planning/public') as {
      checkInForToday: jest.Mock;
    };
    helpers.checkInForToday.mockReturnValue({
      energy: 'low',
      availableTime: 30,
      declaredMinutes: 0,
    });

    let screen = await render(<OverviewScreen />);
    expect(screen.queryByTestId('today-plan-empty')).not.toBeNull();

    // Con espacio declarado el plan vuelve a caber: 60 minutos con energía
    // normal (bloques de 25) entregan exactamente dos pasos.
    helpers.checkInForToday.mockReturnValue({
      energy: 'normal',
      availableTime: 60,
      declaredMinutes: 60,
    });
    screen = await render(<OverviewScreen />);
    expect(screen.getAllByTestId('today-plan-step')).toHaveLength(2);

    helpers.checkInForToday.mockImplementation(() => null);
  });
});
