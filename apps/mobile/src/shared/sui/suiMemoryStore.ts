import AsyncStorage from '@react-native-async-storage/async-storage';
import { localDateKey } from '@/shared/domain/productivity/pure';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';
import {
  EMPTY_SUI_MEMORY,
  parseSuiMemory,
  rememberCompletion,
  rememberVisit,
  SUI_MEMORY_STORAGE_KEY,
  type MemoryUpdate,
  type SuiMemory,
} from './suiMemory';

/**
 * Persistencia de la memoria corta de Sui.
 *
 * Una sola clave, un solo objeto plano: si el JSON está roto o viejo se ignora
 * y se sigue como si no hubiera memoria. Nunca se escribe texto libre, estado
 * de ánimo ni nada que venga del chat.
 */
const read = async (today: string): Promise<SuiMemory> => {
  try {
    const raw = await AsyncStorage.getItem(SUI_MEMORY_STORAGE_KEY);
    if (!raw) return EMPTY_SUI_MEMORY;
    return parseSuiMemory(JSON.parse(raw), today);
  } catch {
    return EMPTY_SUI_MEMORY;
  }
};

const write = async (memory: SuiMemory): Promise<SuiMemory> => {
  await AsyncStorage.setItem(SUI_MEMORY_STORAGE_KEY, JSON.stringify(memory));
  return memory;
};

export const loadSuiMemory = (now = new Date()): Promise<SuiMemory> =>
  runStorageTask([SUI_MEMORY_STORAGE_KEY], () => read(localDateKey(now)));

/** Guarda un logro cerrado; devuelve la memoria resultante. */
export const rememberSuiCompletion = (update: MemoryUpdate): Promise<SuiMemory> =>
  runStorageTask([SUI_MEMORY_STORAGE_KEY], async () => {
    const today = localDateKey(update.now);
    const current = await read(today);
    return write(rememberCompletion(current, update));
  });

/** Marca la visita del día; no escribe si ya se marcó hoy. */
export const rememberSuiVisit = (now = new Date()): Promise<SuiMemory> =>
  runStorageTask([SUI_MEMORY_STORAGE_KEY], async () => {
    const today = localDateKey(now);
    const current = await read(today);
    const next = rememberVisit(current, today);
    return next === current ? current : write(next);
  });

/** Borra la memoria por completo (Ajustes / cierre de sesión). */
export const clearSuiMemory = (): Promise<void> =>
  runStorageTask([SUI_MEMORY_STORAGE_KEY], () => AsyncStorage.removeItem(SUI_MEMORY_STORAGE_KEY));
