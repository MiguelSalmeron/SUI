import { useCallback, useEffect, useState } from 'react';
import { localDateKey } from '@/shared/domain/productivity/pure';
import { useSettingsStore } from '@/shared/preferences/useSettingsStore';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Ritual de cierre del día.
 *
 * Es la única invitación serena del día y vive **dentro** de la app: si las
 * notificaciones están apagadas, el ritual sigue existiendo, pero no se manda
 * nada al sistema operativo. Una sola vez por día; si se cierra, no vuelve
 * hasta mañana.
 *
 * El copy y el resumen los pone `NightlyReportModal`, que ya trae fallback
 * offline cálido. Acá sólo se decide *si se ofrece*.
 */

export const NIGHTLY_TITLE_KEY = 'nightly.title';

/** Antes de esta hora no se ofrece el cierre: todavía es de día. */
export const NIGHTLY_START_HOUR = 20;

const STORAGE_KEY = 'sui-nightly-ritual-v1';

interface RitualDay {
  dayKey: string;
  dismissed: boolean;
}

const readDay = async (dayKey: string): Promise<RitualDay> => {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { dayKey, dismissed: false };
    const parsed = JSON.parse(raw);
    if (parsed?.dayKey !== dayKey) return { dayKey, dismissed: false };
    return { dayKey, dismissed: parsed.dismissed === true };
  } catch {
    return { dayKey, dismissed: false };
  }
};

export const dismissNightlyRitual = (dayKey: string): Promise<void> =>
  runStorageTask([STORAGE_KEY], async () => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ dayKey, dismissed: true }));
  });

interface Options {
  now: Date;
  /** Hay algo que cerrar: sin metas ni hábitos el ritual no tiene sentido. */
  hasSubjects: boolean;
  /** Si el usuario ya está viendo el reporte, no se ofrece otra vez. */
  open: boolean;
}

export const useNightlyRitual = ({ now, hasSubjects, open }: Options) => {
  const personalityEnabled = useSettingsStore((state) => state.suiPersonalityEnabled);
  const contextualEnabled = useSettingsStore((state) => state.contextualHomeEnabled);
  // Si el recordatorio del sistema ya avisa a las 21:30, la tarjeta no se suma:
  // dos invitaciones al mismo cierre es exactamente lo que hay que evitar.
  const notificationsEnabled = useSettingsStore((state) => state.notificationsEnabled);
  const dayKey = localDateKey(now);
  const afterHour = now.getHours() >= NIGHTLY_START_HOUR;
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let active = true;
    void readDay(dayKey)
      .then((day) => {
        if (active) setDismissed(day.dismissed);
      })
      .catch(() => {
        if (active) setDismissed(true);
      });
    return () => {
      active = false;
    };
  }, [dayKey]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    void dismissNightlyRitual(dayKey).catch(() => undefined);
  }, [dayKey]);

  const available =
    personalityEnabled &&
    contextualEnabled &&
    !notificationsEnabled &&
    hasSubjects &&
    afterHour &&
    !open &&
    !dismissed;

  return { available, dismiss };
};
