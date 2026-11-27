import AsyncStorage from '@react-native-async-storage/async-storage';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';
import type { SuiContextKind } from '../model/suiContext';

const STORAGE_KEY = 'sui-home-bubble-v1';
const MAX_DAILY_BUBBLES = 3;
const KINDS: readonly SuiContextKind[] = [
  'carga_alta',
  'oportunidad',
  'celebracion',
  'regreso',
  'memoria',
  'racha',
];

/**
 * Los mensajes de vínculo se dicen una vez y no vuelven hasta mañana: repetir
 * «ayer cerraste X» cada vez que se entra a Inicio deja de ser cálido y pasa a
 * ser insistente. Los contextuales de trabajo sí pueden reaparecer si siguen
 * siendo el estado real del día.
 */
const ONE_SHOT_KINDS: readonly SuiContextKind[] = ['regreso', 'memoria', 'racha'];

export interface SuiBubbleDay {
  dayKey: string;
  dismissed: boolean;
  shown: SuiContextKind[];
}

const readDay = async (dayKey: string): Promise<SuiBubbleDay> => {
  const empty: SuiBubbleDay = { dayKey, dismissed: false, shown: [] };
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return empty;
  try {
    const saved = JSON.parse(raw);
    if (saved?.dayKey !== dayKey || !Array.isArray(saved.shown)) return empty;
    return {
      dayKey,
      dismissed: saved.dismissed === true,
      shown: saved.shown
        .filter((kind: SuiContextKind) => KINDS.includes(kind))
        .slice(0, MAX_DAILY_BUBBLES),
    };
  } catch {
    return empty;
  }
};

export const canShowSuiBubble = (day: SuiBubbleDay, kind: SuiContextKind): boolean => {
  if (day.dismissed) return false;
  // Un mensaje de vínculo ya dicho hoy no vuelve, aunque siga siendo verdad.
  if (ONE_SHOT_KINDS.includes(kind) && day.shown.includes(kind)) return false;
  return day.shown.at(-1) === kind || day.shown.length < MAX_DAILY_BUBBLES;
};

export const loadSuiBubbleDay = (dayKey: string): Promise<SuiBubbleDay> =>
  runStorageTask([STORAGE_KEY], () => readDay(dayKey));

export const rememberSuiBubble = (dayKey: string, kind: SuiContextKind): Promise<SuiBubbleDay> =>
  runStorageTask([STORAGE_KEY], async () => {
    const day = await readDay(dayKey);
    if (canShowSuiBubble(day, kind) && day.shown.at(-1) !== kind) {
      day.shown.push(kind);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(day));
    }
    return day;
  });

export const dismissSuiBubble = (dayKey: string): Promise<SuiBubbleDay> =>
  runStorageTask([STORAGE_KEY], async () => {
    const day = { ...(await readDay(dayKey)), dismissed: true };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(day));
    return day;
  });
