import AsyncStorage from '@react-native-async-storage/async-storage';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';

/**
 * Ánimo del día, elegido por la persona y no inferido.
 *
 * Sui no adivina cómo estás: si querés, se lo decís y él ajusta cuánto habla.
 * Se guarda local, se descarta a medianoche y **elegir no decirlo también se
 * respeta**: sin respuesta no insiste hasta mañana. Nunca se sincroniza.
 */

export type SuiDailyMood = 'energized' | 'steady' | 'low';

export const SUI_DAILY_MOOD_STORAGE_KEY = 'sui-daily-mood-v1';

export interface SuiDailyMoodEntry {
  /** Día local de la elección (YYYY-MM-DD). */
  dayKey: string;
  mood: SuiDailyMood | null;
  /** Eligió no decir nada hoy: no se vuelve a preguntar hasta mañana. */
  skipped: boolean;
}

/**
 * Metadatos de la pregunta, aparte de la elección del día.
 *
 * Preguntar todos los días se vuelve un formulario. Se pregunta como mucho cada
 * `ASK_EVERY_DAYS`, y después de dos «hoy no» seguidos Sui se calla por
 * `QUIET_AFTER_DECLINES` días: el silencio también es una respuesta.
 */
export interface SuiMoodPromptMeta {
  /** Último día en que se mostró la pregunta. */
  lastAskedOn: string | null;
  /** «Hoy no» consecutivos; se resetea al elegir un ánimo. */
  declinesInARow: number;
}

export const MOOD_ASK_EVERY_DAYS = 3;
export const MOOD_QUIET_AFTER_DECLINES = 14;

export const emptyPromptMeta: SuiMoodPromptMeta = { lastAskedOn: null, declinesInARow: 0 };

const MOODS: readonly SuiDailyMood[] = ['energized', 'steady', 'low'];

export const emptyDailyMood = (dayKey: string): SuiDailyMoodEntry => ({
  dayKey,
  mood: null,
  skipped: false,
});

/** Normaliza lo leído: un día viejo o un valor raro equivale a no haber elegido. */
export const parseDailyMood = (raw: unknown, today: string): SuiDailyMoodEntry => {
  if (!raw || typeof raw !== 'object') return emptyDailyMood(today);
  const value = raw as Partial<Record<keyof SuiDailyMoodEntry, unknown>>;
  if (value.dayKey !== today) return emptyDailyMood(today);
  const mood =
    typeof value.mood === 'string' && MOODS.includes(value.mood as SuiDailyMood)
      ? (value.mood as SuiDailyMood)
      : null;
  return { dayKey: today, mood, skipped: value.skipped === true && mood === null };
};

/** Lee los metadatos de la pregunta; cualquier valor raro se descarta. */
export const parsePromptMeta = (raw: unknown): SuiMoodPromptMeta => {
  if (!raw || typeof raw !== 'object') return emptyPromptMeta;
  const value = raw as Partial<Record<keyof SuiMoodPromptMeta, unknown>>;
  return {
    lastAskedOn: typeof value.lastAskedOn === 'string' ? value.lastAskedOn : null,
    declinesInARow:
      typeof value.declinesInARow === 'number' && Number.isFinite(value.declinesInARow)
        ? Math.max(0, Math.floor(value.declinesInARow))
        : 0,
  };
};

const daysSince = (from: string | null, today: string): number | null => {
  if (!from) return null;
  const start = Date.parse(`${from}T00:00:00`);
  const end = Date.parse(`${today}T00:00:00`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const days = Math.round((end - start) / 86_400_000);
  return days >= 0 ? days : null;
};

/**
 * ¿Toca preguntar hoy? Combina las tres guardas: no haber elegido, no haber
 * declinado hoy y respetar la cadencia y el silencio tras varios «no».
 */
export const shouldAskDailyMood = (
  entry: SuiDailyMoodEntry,
  today: string,
  meta: SuiMoodPromptMeta = emptyPromptMeta,
): boolean => {
  if (entry.dayKey !== today || entry.mood !== null || entry.skipped) return false;
  const sinceAsk = daysSince(meta.lastAskedOn, today);

  // Dos «hoy no» seguidos: Sui deja de preguntar por dos semanas completas.
  if (meta.declinesInARow >= 2) {
    return sinceAsk !== null && sinceAsk >= MOOD_QUIET_AFTER_DECLINES;
  }
  return sinceAsk === null || sinceAsk >= MOOD_ASK_EVERY_DAYS;
};

/** Todo lo guardado: la elección del día y la cadencia de la pregunta. */
export interface SuiDailyMoodSnapshot {
  entry: SuiDailyMoodEntry;
  meta: SuiMoodPromptMeta;
}

const readSnapshot = async (today: string): Promise<SuiDailyMoodSnapshot> => {
  try {
    const raw = await AsyncStorage.getItem(SUI_DAILY_MOOD_STORAGE_KEY);
    if (!raw) return { entry: emptyDailyMood(today), meta: emptyPromptMeta };
    const parsed = JSON.parse(raw);
    return { entry: parseDailyMood(parsed, today), meta: parsePromptMeta(parsed?.meta) };
  } catch {
    return { entry: emptyDailyMood(today), meta: emptyPromptMeta };
  }
};

const writeSnapshot = async (snapshot: SuiDailyMoodSnapshot): Promise<SuiDailyMoodSnapshot> => {
  await AsyncStorage.setItem(
    SUI_DAILY_MOOD_STORAGE_KEY,
    JSON.stringify({
      dayKey: snapshot.entry.dayKey,
      mood: snapshot.entry.mood,
      skipped: snapshot.entry.skipped,
      meta: snapshot.meta,
    }),
  );
  return snapshot;
};

export const loadDailyMood = (today: string): Promise<SuiDailyMoodSnapshot> =>
  runStorageTask([SUI_DAILY_MOOD_STORAGE_KEY], () => readSnapshot(today));

export const rememberDailyMood = (
  mood: SuiDailyMood,
  today: string,
): Promise<SuiDailyMoodSnapshot> =>
  runStorageTask([SUI_DAILY_MOOD_STORAGE_KEY], () =>
    writeSnapshot({
      entry: { dayKey: today, mood, skipped: false },
      // Elegir un ánimo limpia los «no» previos: no está rechazando a Sui.
      meta: { lastAskedOn: today, declinesInARow: 0 },
    }),
  );

export const skipDailyMood = (today: string): Promise<SuiDailyMoodSnapshot> =>
  runStorageTask([SUI_DAILY_MOOD_STORAGE_KEY], async () => {
    const current = await readSnapshot(today);
    return writeSnapshot({
      entry: { dayKey: today, mood: null, skipped: true },
      meta: { lastAskedOn: today, declinesInARow: current.meta.declinesInARow + 1 },
    });
  });

/** Registra que la pregunta se mostró, para respetar la cadencia. */
export const noteMoodAsked = (today: string): Promise<SuiDailyMoodSnapshot> =>
  runStorageTask([SUI_DAILY_MOOD_STORAGE_KEY], async () => {
    const current = await readSnapshot(today);
    return writeSnapshot({
      entry: current.entry,
      meta: { ...current.meta, lastAskedOn: today },
    });
  });

export const clearDailyMood = (): Promise<void> =>
  runStorageTask([SUI_DAILY_MOOD_STORAGE_KEY], () =>
    AsyncStorage.removeItem(SUI_DAILY_MOOD_STORAGE_KEY),
  );
