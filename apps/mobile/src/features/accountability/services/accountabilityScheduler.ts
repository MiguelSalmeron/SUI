import { getEffectiveSchedule } from '@/shared/focus/effectiveSchedule';
/**
 * Scheduler de Accountability (Fase 2) — plan §7.2.
 *
 * Traduce el plan puro de `model/notificationPlan` a las primitivas de
 * `shared/infrastructure/notifications`. Sin reglas de negocio propias:
 * decide sólo cómo materializar (canales, copy i18n, payload) lo que el
 * planificador determinó. Idempotente: re-ejecutar reemplaza los mismos
 * identificadores, nunca duplica. Nunca solicita permisos ni lanza.
 */

import { runNotificationTask } from '@/shared/infrastructure/notificationTasks';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { resolveLocale, translate } from '@/shared/i18n/i18n';
import {
  cancelScheduledNotification,
  getNotificationPermission,
  getScheduledNotificationIdentifiers,
  scheduleLocalNotification,
} from '@/shared/infrastructure/notifications';
import type { NotificationDelivery } from '@/shared/infrastructure/notificationDelivery';
import type { LocalNotificationChannel } from '@/shared/infrastructure/notifications';
import { planNotifications, type PlannedAlert } from '../model/notificationPlan';
import type {
  AccountabilityCommitment,
  AccountabilityProfile,
  FollowUpCycle,
} from '../model/accountabilityTypes';

/**
 * Un canal por nivel. No reutilizamos el id viejo `accountability`: si el
 * sistema ya lo creó en DEFAULT, Android ignora un cambio de importancia.
 */
export const ACCOUNTABILITY_DELIVERY_CHANNELS: Record<
  NotificationDelivery,
  LocalNotificationChannel
> = {
  informative: { id: 'sui-informativo', name: 'Avisos de seguimiento' },
  followUp: { id: 'sui-seguimiento', name: 'Seguimiento de compromisos' },
  critical: { id: 'sui-critico', name: 'Decisiones pendientes' },
};

/** Prefijo de identificadores del dominio (plan §7.2). */
export const ACCOUNTABILITY_ID_PREFIX = 'sui-accountability:';

/** Marca de payload para enrutar el toque hacia el check-in (Fase 3). */
export const ACCOUNTABILITY_PAYLOAD_TYPE = 'accountability_follow_up';

export const ACCOUNTABILITY_DIGEST_PAYLOAD_TYPE = 'accountability_digest';

const commitmentById = new Map<string, AccountabilityCommitment>();

const rememberCommitments = (commitments: AccountabilityCommitment[]): void => {
  commitmentById.clear();
  for (const commitment of commitments) commitmentById.set(commitment.id, commitment);
};

const DISCRETE_COPY: Record<
  Exclude<PlannedAlert['stage'], 'review'>,
  { titleKey: string; bodyKey: string }
> = {
  prepare: {
    titleKey: 'accountability.lockScreen.prepare.title',
    bodyKey: 'accountability.lockScreen.prepare.body',
  },
  due: {
    titleKey: 'accountability.lockScreen.due.title',
    bodyKey: 'accountability.lockScreen.due.body',
  },
  check_in: {
    titleKey: 'accountability.lockScreen.checkIn.title',
    bodyKey: 'accountability.lockScreen.checkIn.body',
  },
  overdue: {
    titleKey: 'accountability.lockScreen.overdue.title',
    bodyKey: 'accountability.lockScreen.overdue.body',
  },
};

/**
 * Copy resuelto con el locale actual. En pantalla bloqueada discreta no entra
 * la acción: el título de la meta puede quedar a la vista de otra persona.
 */
const resolveCopy = (
  alert: PlannedAlert,
  profile: AccountabilityProfile,
): { title: string; body: string } => {
  const preference = useSettingsStore.getState().language;
  const locale = resolveLocale(preference);
  const text = (key: string, values?: Record<string, string | number>) =>
    translate(locale, key as Parameters<typeof translate>[1], values);
  if (alert.kind === 'digest') {
    return {
      title: text(alert.titleKey),
      body: text(alert.bodyKey, alert.summary),
    };
  }
  if (profile.lockScreenDetail !== 'full') {
    // El digest ya salió arriba. `review` no es un aviso de compromiso.
    if (alert.stage === 'review') {
      return { title: text(alert.titleKey), body: text(alert.bodyKey) };
    }
    const discrete = DISCRETE_COPY[alert.stage];
    return { title: text(discrete.titleKey), body: text(discrete.bodyKey) };
  }
  const action = commitmentById.get(alert.commitmentId)?.nextAction ?? '';
  const values = { action: action.slice(0, 120) };
  const message = text(alert.messageKey, values);
  return {
    title: text(alert.titleKey),
    body: text(alert.bodyKey, { message }),
  };
};

const materializeAlert = async (
  alert: PlannedAlert,
  profile: AccountabilityProfile,
): Promise<void> => {
  const { title, body } = resolveCopy(alert, profile);
  await scheduleLocalNotification({
    identifier: alert.identifier,
    title,
    body,
    data:
      alert.kind === 'digest'
        ? { type: ACCOUNTABILITY_DIGEST_PAYLOAD_TYPE, period: alert.period, stage: alert.stage }
        : {
            type: ACCOUNTABILITY_PAYLOAD_TYPE,
            commitmentId: alert.commitmentId,
            cycleId: alert.cycleId,
            stage: alert.stage,
          },
    trigger: { kind: 'date', date: alert.fireAt },
    channel: ACCOUNTABILITY_DELIVERY_CHANNELS[alert.delivery],
    delivery: alert.delivery,
  });
};

export type ApplyPlanResult = {
  scheduled: number;
  cancelled: number;
  permission: 'granted' | 'denied' | 'blocked';
};

/**
 * Consulta permiso, construye el plan y lo aplica (programa + cancela).
 * Idempotente y silenciosa ante fallos del SDK: un error de Expo nunca rompe
 * la app (plan §12, integración móvil).
 */
export const scheduleAccountabilityNotifications = async (input: {
  isCurrent?: () => boolean;
  profile: AccountabilityProfile;
  commitments: AccountabilityCommitment[];
  cycles: FollowUpCycle[];
  now?: Date;
  horizonDays?: number;
}): Promise<ApplyPlanResult> =>
  runNotificationTask(async () => {
    const isCurrent = input.isCurrent ?? (() => true);
    if (!isCurrent()) return { scheduled: 0, cancelled: 0, permission: 'blocked' };
    const permission = await getNotificationPermission().catch(() => 'blocked' as const);
    if (!isCurrent()) return { scheduled: 0, cancelled: 0, permission };
    if (permission !== 'granted') {
      // Sin permiso: aseguramos limpiar la agenda previa del dominio.
      const previous = await getScheduledNotificationIdentifiers();
      const stale = previous.filter((id) => id.startsWith(ACCOUNTABILITY_ID_PREFIX));
      for (const identifier of stale) {
        if (!isCurrent()) break;
        await cancelScheduledNotification(identifier);
      }
      return { scheduled: 0, cancelled: stale.length, permission };
    }

    rememberCommitments(input.commitments);
    const scheduledIdentifiers = await getScheduledNotificationIdentifiers();
    if (!isCurrent()) return { scheduled: 0, cancelled: 0, permission };
    const plan = planNotifications({
      profile: input.profile,
      commitments: input.commitments,
      cycles: input.cycles,
      now: input.now ?? new Date(),
      permission,
      scheduledIdentifiers,
      effectiveSchedule: getEffectiveSchedule(),
      ...(input.horizonDays !== undefined ? { horizonDays: input.horizonDays } : {}),
    });

    let scheduled = 0;
    for (const alert of plan.alerts) {
      if (!isCurrent()) break;
      try {
        await materializeAlert(alert, input.profile);
        if (!isCurrent()) {
          await cancelScheduledNotification(alert.identifier);
          break;
        }
        scheduled += 1;
      } catch {
        // Alerta individual fallida no aborta el resto.
      }
    }
    let cancelled = 0;
    for (const identifier of plan.cancels) {
      if (!isCurrent()) break;
      try {
        await cancelScheduledNotification(identifier);
        cancelled += 1;
      } catch {
        // idem
      }
    }
    return { scheduled, cancelled, permission };
  });

/** Cancela todas las alertas de accountability actualmente programadas. */
const cancelAccountabilityNotifications = async (isCurrent: () => boolean): Promise<number> => {
  if (!isCurrent()) return 0;
  const scheduled = await getScheduledNotificationIdentifiers();
  const ours = scheduled.filter((id) => id.startsWith(ACCOUNTABILITY_ID_PREFIX));
  let cancelled = 0;
  for (const identifier of ours) {
    if (!isCurrent()) break;
    await cancelScheduledNotification(identifier);
    cancelled += 1;
  }
  return cancelled;
};

export const cancelAllAccountabilityNotifications = (
  isCurrent: () => boolean = () => true,
): Promise<number> => runNotificationTask(() => cancelAccountabilityNotifications(isCurrent));
