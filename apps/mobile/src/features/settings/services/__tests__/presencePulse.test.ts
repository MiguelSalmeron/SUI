jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  SchedulableTriggerInputTypes: {
    DAILY: 'daily',
    DATE: 'date',
  },
  AndroidImportance: {
    DEFAULT: 3,
    HIGH: 4,
    MAX: 5,
  },
}));

jest.mock('@/features/accountability/public', () => {
  const rules = jest.requireActual('@/features/accountability/model/commitmentRules');
  const state = {
    profile: {
      quietHours: { startMinute: 22 * 60, endMinute: 7 * 60 },
      restDays: [] as string[],
    },
  };
  return {
    isInQuietHours: rules.isInQuietHours,
    isRestDay: rules.isRestDay,
    useAccountabilityStore: {
      getState: () => state,
      setState: (partial: { profile?: object }) => {
        if (partial.profile) Object.assign(state.profile, partial.profile);
      },
    },
  };
});

jest.mock('@/shared/domain/productivity/public', () => {
  const state = {
    goals: [] as { id: string; title: string; completed: boolean }[],
    habits: [] as { id: string; title: string; completed: boolean }[],
  };
  return {
    useProductivityStore: {
      getState: () => state,
      setState: (partial: { goals?: typeof state.goals; habits?: typeof state.habits }) => {
        if (partial.goals) state.goals = partial.goals;
        if (partial.habits) state.habits = partial.habits;
      },
    },
  };
});

import * as Notifications from 'expo-notifications';
import { useAccountabilityStore } from '@/features/accountability/public';
import { useProductivityStore } from '@/shared/domain/productivity/public';
import { planPresence } from '../presencePlan';
import { resetPresenceOpenedMemory } from '../presenceOpened';
import { notePresenceOpened, reconcilePresence } from '../presencePulse';

const quiet = { startMinute: 22 * 60, endMinute: 7 * 60 };
const now = new Date(2026, 9, 7, 15, 10, 0);

const emptyPlan = {
  now,
  quietHours: quiet,
  restDays: [] as const,
  subjects: [],
  openedSlotIds: [],
  occupied: [],
};

describe('planPresence', () => {
  it('agenda cada 45 minutos y repite a los 20 si no se abrió', () => {
    const alerts = planPresence(emptyPlan);
    const first = alerts[0];
    const repeat = alerts.find((alert) => alert.identifier === `${first?.identifier}:re`);

    expect(first?.fireAt).toEqual(new Date(2026, 9, 7, 15, 15, 0));
    expect(first?.titleKey).toBe('notifications.presence.writeTitle');
    expect(repeat?.fireAt).toEqual(new Date(2026, 9, 7, 15, 35, 0));
    expect(repeat?.bodyKey).toBe('notifications.presence.reissueBody');

    const primaries = alerts.filter((alert) => !alert.reissue);
    expect(primaries[1]?.fireAt.getTime()).toBe(
      (primaries[0]?.fireAt.getTime() ?? 0) + 45 * 60 * 1000,
    );
    expect(
      alerts.some((alert) => alert.fireAt.getHours() >= 22 || alert.fireAt.getHours() < 7),
    ).toBe(false);
  });

  it('no avisa de noche', () => {
    const alerts = planPresence({ ...emptyPlan, now: new Date(2026, 9, 7, 23, 10, 0) });
    expect(
      alerts.every((alert) => alert.fireAt.getHours() >= 7 && alert.fireAt.getHours() < 22),
    ).toBe(true);
    expect(alerts.every((alert) => alert.fireAt.getDate() === 8)).toBe(true);
  });

  it('se salta el día de descanso', () => {
    const alerts = planPresence({ ...emptyPlan, restDays: ['wed'] });
    expect(alerts.some((alert) => alert.slotId.startsWith('2026-10-07'))).toBe(false);
    expect(alerts.some((alert) => alert.slotId.startsWith('2026-10-08'))).toBe(true);
  });

  it('no repite una franja ya abierta ni una repetición que cae en silencio', () => {
    const opened = planPresence({ ...emptyPlan, openedSlotIds: ['2026-10-07:915'] });
    expect(opened.some((alert) => alert.identifier === 'sui-presence:2026-10-07:915')).toBe(true);
    expect(opened.some((alert) => alert.identifier.endsWith(':915:re'))).toBe(false);

    const late = planPresence({
      ...emptyPlan,
      now: new Date(2026, 9, 7, 21, 0, 0),
      quietHours: { startMinute: 21 * 60 + 30, endMinute: 7 * 60 },
    });
    expect(late.some((alert) => alert.identifier === 'sui-presence:2026-10-07:1275')).toBe(true);
    expect(late.some((alert) => alert.identifier === 'sui-presence:2026-10-07:1275:re')).toBe(
      false,
    );
  });

  it('omite la franja si seguimiento ya va a sonar ahí', () => {
    const alerts = planPresence({
      ...emptyPlan,
      occupied: [{ identifier: 'sui-accountability:due', fireAt: new Date(2026, 9, 7, 15, 15, 0) }],
    });
    expect(alerts.some((alert) => alert.slotId === '2026-10-07:915')).toBe(false);
    expect(alerts.some((alert) => alert.slotId === '2026-10-07:960')).toBe(true);
  });

  it('nombra la meta y rota por id', () => {
    const alerts = planPresence({
      ...emptyPlan,
      subjects: [
        { id: 'b', kind: 'habit', title: 'Caminar' },
        { id: 'a', kind: 'goal', title: 'R'.repeat(80) },
      ],
    });
    const first = alerts[0];
    expect(first?.values.title).toBe('R'.repeat(60));
    expect(first?.titleKey).toBe('notifications.presence.subjectTitle');
    expect(alerts[1]?.bodyKey).toBe('notifications.presence.reissueSubjectBody');
  });
});

describe('reconcilePresence', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPresenceOpenedMemory();
    useAccountabilityStore.setState({
      profile: { ...useAccountabilityStore.getState().profile, quietHours: quiet, restDays: [] },
    });
    useProductivityStore.setState({ goals: [], habits: [] });
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      granted: true,
      canAskAgain: true,
    } as never);
    jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  });

  it('programa con sonido y cancela el pulso horario viejo', async () => {
    jest
      .mocked(Notifications.getAllScheduledNotificationsAsync)
      .mockResolvedValue([
        { identifier: 'sui-hourly:viejo' },
        { identifier: 'sui-nightly-report' },
      ] as never);

    await expect(reconcilePresence({ now })).resolves.toBe('scheduled');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith('sui-hourly:viejo');
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith(
      'sui-nightly-report',
    );
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      'sui-presencia',
      expect.objectContaining({ name: 'Presencia', importance: 4, sound: 'default' }),
    );
    const first = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls[0]?.[0];
    expect(first?.content.body).toBe('Escribile a Sui. Una frase alcanza.');
    expect(first?.trigger).toMatchObject({ channelId: 'sui-presencia' });
  });

  it('pide permiso sólo cuando se le indica y no agenda si lo niegan', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: true,
    } as never);

    await expect(reconcilePresence({ requestPermission: true })).resolves.toBe('denied');
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it('cancela el lote si el permiso quedó bloqueado', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    jest
      .mocked(Notifications.getAllScheduledNotificationsAsync)
      .mockResolvedValue([
        { identifier: 'sui-presence:2026-10-07:915' },
        { identifier: 'sui-accountability:due' },
      ] as never);

    await expect(reconcilePresence()).resolves.toBe('blocked');
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      'sui-presence:2026-10-07:915',
    );
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalledWith(
      'sui-accountability:due',
    );
  });

  it('al abrir la franja cancela la repetición y no la vuelve a programar', async () => {
    await notePresenceOpened('2026-10-07:915');
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
      'sui-presence:2026-10-07:915:re',
    );

    await reconcilePresence({ now });
    const scheduled = jest
      .mocked(Notifications.scheduleNotificationAsync)
      .mock.calls.map((call) => call[0]?.identifier);
    expect(scheduled).not.toContain('sui-presence:2026-10-07:915:re');
    expect(scheduled).toContain('sui-presence:2026-10-07:915');
  });

  it('usa el título de la meta cuando hay una', async () => {
    useProductivityStore.setState({
      goals: [{ id: 'a', title: 'Regar', completed: false }] as never,
      habits: [{ id: 'b', title: 'Hecho', completed: true }] as never,
    });

    await reconcilePresence({ now });
    const first = jest.mocked(Notifications.scheduleNotificationAsync).mock.calls[0]?.[0];
    expect(first?.content.title).toBe('Regar');
    expect(first?.content.body).toBe('Sigue en el plan. Dale ahora.');
  });
});
