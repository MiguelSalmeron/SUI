/**
 * Primitivas compartidas de notificaciones push LOCALES (expo-notifications).
 *
 * Arquitectura 100% local / offline: las alertas se programan en el propio
 * dispositivo y nunca salen del teléfono. Este módulo es la única capa que
 * toca expo-notifications; las features (p. ej. reporte nocturno o el final
 * de una sesión Pomodoro) describen qué notificar y este módulo se encarga
 * del canal de Android, el trigger y la programación.
 */

import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { NotificationResponse } from 'expo-notifications';
import type { NotificationDelivery } from './notificationDelivery';

export type { NotificationDelivery } from './notificationDelivery';

export type NotificationPermissionStatus = 'granted' | 'denied' | 'blocked';

export type LocalNotificationTrigger =
  { kind: 'date'; date: Date } | { kind: 'daily'; hour: number; minute: number };

export type LocalNotificationChannel = { id: string; name: string };

export type LocalNotificationRequest = {
  /** Identificador estable: re-programar reemplaza, no duplica. */
  identifier: string;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  trigger: LocalNotificationTrigger;
  /** Canal Android donde se entrega la alerta (se ignora en iOS). */
  channel: LocalNotificationChannel;
  /**
   * Visibilidad en Android. Si se omite, queda informativa y sin sonido:
   * un caller viejo no se vuelve ruidoso por accidente.
   */
  delivery?: NotificationDelivery;
};

/**
 * Handler global: muestra la notificación incluso con la app en primer plano.
 * Debe registrarse una sola vez al inicio de la app.
 */
export const configureNotificationHandler = (): void => {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
};

const permissionStatus = (permission: {
  granted: boolean;
  canAskAgain: boolean;
}): NotificationPermissionStatus => {
  if (permission.granted) return 'granted';
  return permission.canAskAgain ? 'denied' : 'blocked';
};

/** Consulta el permiso actual sin solicitarlo nunca. */
export const getNotificationPermission = async (): Promise<NotificationPermissionStatus> => {
  return permissionStatus(await Notifications.getPermissionsAsync());
};

/**
 * Solicita permiso sólo si el estado actual lo permite (previamente negado
 * pero re-preguntable). Devuelve el estado resultante sin lanzar.
 */
export const requestNotificationPermission = async (): Promise<NotificationPermissionStatus> => {
  const current = await getNotificationPermission();
  if (current !== 'denied') return current;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted ? 'granted' : 'denied';
};

/** Cancela una notificación programada; no-op silencioso si no existe. */
export const cancelScheduledNotification = async (identifier: string): Promise<void> => {
  await Notifications.cancelScheduledNotificationAsync(identifier).catch(() => undefined);
};

export interface ScheduledNotificationFire {
  identifier: string;
  /** null si el trigger no es una fecha concreta (diario, inmediato). */
  fireAt: Date | null;
}

const asFireDate = (value: unknown): Date | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const millis = value < 1e11 ? value * 1000 : value;
    const date = new Date(millis);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === 'string' && value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
};

const fireAtFromTrigger = (trigger: Notifications.NotificationTrigger): Date | null => {
  if (!trigger || typeof trigger !== 'object' || !('date' in trigger)) return null;
  return asFireDate((trigger as { date?: unknown }).date);
};

/**
 * Identificadores y, si el trigger es una fecha, el momento en que disparan.
 * Primitiva genérica: el caller decide qué subconjunto le importa.
 * Nunca lanza; en error devuelve lista vacía.
 */
export const getScheduledNotificationFires = async (): Promise<ScheduledNotificationFire[]> => {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled.flatMap((item) => {
      if (typeof item.identifier !== 'string') return [];
      return [{ identifier: item.identifier, fireAt: fireAtFromTrigger(item.trigger) }];
    });
  } catch {
    return [];
  }
};

/**
 * Identificadores actualmente programados en el sistema. Primitiva genérica
 * para reconciliación: el caller decide qué subconjunto le importa.
 * Nunca lanza; en error devuelve lista vacía.
 */
export const getScheduledNotificationIdentifiers = async (): Promise<string[]> => {
  const scheduled = await getScheduledNotificationFires();
  return scheduled.map((item) => item.identifier);
};

/**
 * Respuesta a la notificación que abrió la app (cold start), o `null`.
 * Primitiva genérica: el caller decide el enrutamiento por payload.
 */
export const getLastNotificationResponseAsync = async (): Promise<NotificationResponse | null> => {
  try {
    return (await Notifications.getLastNotificationResponseAsync()) ?? null;
  } catch {
    return null;
  }
};

/**
 * Suscripción a toques de notificaciones con la app abierta (warm start).
 * Devuelve la función de desuscripción. Primitiva genérica.
 */
export const addNotificationResponseListener = (
  listener: (response: NotificationResponse) => void,
): (() => void) => {
  const subscription = Notifications.addNotificationResponseReceivedListener(listener);
  return () => subscription.remove();
};

/**
 * Mapea el nivel a importancia, sonido y vibración.
 * El canal ya tiene que ser distinto por nivel: Android conserva la
 * importancia de la primera vez que se crea el id.
 */
const androidChannelOptions = (
  delivery: NotificationDelivery,
): Notifications.NotificationChannelInput => {
  if (delivery === 'followUp') {
    return {
      name: '',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 400, 200, 400],
    };
  }
  if (delivery === 'critical') {
    return {
      name: '',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      enableVibrate: true,
      vibrationPattern: [0, 800, 200, 800, 200, 800],
    };
  }
  return {
    name: '',
    importance: Notifications.AndroidImportance.DEFAULT,
    sound: undefined,
    enableVibrate: false,
  };
};

const buildExpoTrigger = (
  trigger: LocalNotificationTrigger,
  channelId?: string,
): Notifications.NotificationTriggerInput => {
  const channel = channelId ? { channelId } : {};
  if (trigger.kind === 'daily') {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: trigger.hour,
      minute: trigger.minute,
      ...channel,
    };
  }
  return {
    type: Notifications.SchedulableTriggerInputTypes.DATE,
    date: trigger.date,
    ...channel,
  };
};

/**
 * Programa (o re-programa) una notificación local. En Android asegura el
 * canal antes de agendar. Crea el canal si hace falta; no solicita permisos.
 */
export const scheduleLocalNotification = async (
  request: LocalNotificationRequest,
): Promise<void> => {
  if (Platform.OS === 'android') {
    const options = androidChannelOptions(request.delivery ?? 'informative');
    await Notifications.setNotificationChannelAsync(request.channel.id, {
      ...options,
      name: request.channel.name,
    });
  }

  const channelId = Platform.OS === 'android' ? request.channel.id : undefined;
  await Notifications.scheduleNotificationAsync({
    identifier: request.identifier,
    content: {
      title: request.title,
      ...(request.body ? { body: request.body } : {}),
      ...(request.data ? { data: request.data } : {}),
    },
    trigger: buildExpoTrigger(request.trigger, channelId),
  });
};
