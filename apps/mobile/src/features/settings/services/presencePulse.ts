/**
 * Presencia local: una franja cada 45 minutos, con sonido, tenga o no metas.
 * Repone el lote al abrir la app y al volver a primer plano. No usa FCM y no
 * vuelve a pedir permiso si el arranque ya lo pidió.
 */

import { useAccountabilityStore } from '@/features/accountability/public';
import { useProductivityStore } from '@/shared/domain/productivity/public';
import { resolveLocale, translate } from '@/shared/i18n/i18n';
import {
  cancelScheduledNotification,
  getNotificationPermission,
  getScheduledNotificationFires,
  requestNotificationPermission,
  scheduleLocalNotification,
} from '@/shared/infrastructure/notifications';
import { runNotificationTask } from '@/shared/infrastructure/notificationTasks';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import {
  LEGACY_HOURLY_PREFIX,
  planPresence,
  PRESENCE_PREFIX,
  presenceIdentifier,
  type PresenceAlert,
  type PresenceSubject,
} from './presencePlan';
import {
  loadPresenceOpened,
  persistPresenceOpened,
  presenceOpenedSlotIds,
  rememberPresenceOpened,
} from './presenceOpened';

export const PRESENCE_PAYLOAD_TYPE = 'presence_follow_up';

const PRESENCE_CHANNEL = { id: 'sui-presencia', name: 'Presencia' };

const subjectsFromStore = (): PresenceSubject[] => {
  const { goals, habits } = useProductivityStore.getState();
  const fromGoals = goals
    .filter((goal) => !goal.completed)
    .map((goal) => ({ id: goal.id, kind: 'goal' as const, title: goal.title }));
  const fromHabits = habits
    .filter((habit) => !habit.completed)
    .map((habit) => ({ id: habit.id, kind: 'habit' as const, title: habit.title }));
  return [...fromGoals, ...fromHabits];
};

const belongsToPresence = (identifier: string): boolean =>
  identifier.startsWith(PRESENCE_PREFIX) || identifier.startsWith(LEGACY_HOURLY_PREFIX);

const cancelPresence = async (keep: ReadonlySet<string>): Promise<void> => {
  const scheduled = await getScheduledNotificationFires();
  await Promise.all(
    scheduled
      .filter((item) => belongsToPresence(item.identifier) && !keep.has(item.identifier))
      .map((item) => cancelScheduledNotification(item.identifier)),
  );
};

const programPresence = async (now: Date): Promise<void> => {
  await loadPresenceOpened();
  const profile = useAccountabilityStore.getState().profile;
  const scheduled = await getScheduledNotificationFires();
  const alerts = planPresence({
    now,
    quietHours: profile.quietHours,
    restDays: profile.restDays,
    subjects: subjectsFromStore(),
    openedSlotIds: presenceOpenedSlotIds(),
    occupied: scheduled.flatMap((item) =>
      item.fireAt ? [{ identifier: item.identifier, fireAt: item.fireAt }] : [],
    ),
  });
  await cancelPresence(new Set(alerts.map((alert) => alert.identifier)));

  const locale = resolveLocale(useSettingsStore.getState().language);
  for (const alert of alerts) {
    if (alert.reissue && presenceOpenedSlotIds().includes(alert.slotId)) {
      await cancelScheduledNotification(alert.identifier);
      continue;
    }
    await materialize(alert, locale);
  }
};

const materialize = async (
  alert: PresenceAlert,
  locale: ReturnType<typeof resolveLocale>,
): Promise<void> => {
  await scheduleLocalNotification({
    identifier: alert.identifier,
    title: translate(locale, alert.titleKey, alert.values),
    body: translate(locale, alert.bodyKey, alert.values),
    data: {
      type: PRESENCE_PAYLOAD_TYPE,
      slotId: alert.slotId,
      ...(alert.job ? { job: alert.job } : {}),
      ...(alert.subjectId ? { subjectId: alert.subjectId } : {}),
      ...(alert.subjectKind ? { subjectKind: alert.subjectKind } : {}),
    },
    trigger: { kind: 'date', date: alert.fireAt },
    channel: PRESENCE_CHANNEL,
    // Con sonido: un canal informativo se pierde en el bolsillo.
    delivery: 'followUp',
  });
};

export type PresenceResult = 'scheduled' | 'denied' | 'blocked' | 'error';

/**
 * Repone las franjas si el permiso ya está concedido.
 * `requestPermission` pide el diálogo sólo en el arranque.
 */
export const reconcilePresence = async (options?: {
  requestPermission?: boolean;
  /** Reloj inyectable para pruebas. En la app es el momento del dispositivo. */
  now?: Date;
}): Promise<PresenceResult> =>
  runNotificationTask(async () => {
    try {
      const permission = options?.requestPermission
        ? await requestNotificationPermission()
        : await getNotificationPermission();
      if (permission !== 'granted') {
        await cancelPresence(new Set());
        return permission === 'blocked' ? 'blocked' : 'denied';
      }
      await programPresence(options?.now ?? new Date());
      return 'scheduled';
    } catch {
      return 'error';
    }
  });

/**
 * El toque cuenta como apertura de esa franja y cancela la repetición.
 * Abrir la app por otro motivo no pasa por acá.
 */
export const notePresenceOpened = (slotId: string): Promise<void> => {
  if (!slotId) return Promise.resolve();
  rememberPresenceOpened(slotId);
  return runNotificationTask(async () => {
    await persistPresenceOpened();
    await cancelScheduledNotification(presenceIdentifier(slotId, true));
  });
};
