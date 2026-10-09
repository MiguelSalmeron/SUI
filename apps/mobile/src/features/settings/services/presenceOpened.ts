/**
 * Franjas de presencia que el usuario ya abrió. La repetición no se vuelve a
 * programar si el id está acá. La memoria se actualiza al toque, antes de
 * persistir, para que una reconciliación concurrente la vea.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { runStorageTask } from '@/shared/infrastructure/storage/storageTasks';

const STORAGE_KEY = 'sui-presence-v1';
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 80;

interface OpenedEntry {
  slotId: string;
  openedAt: string;
}

const opened = new Map<string, string>();
let loaded = false;

const prune = (now: Date): void => {
  const cutoff = now.getTime() - MAX_AGE_MS;
  for (const [slotId, openedAt] of opened) {
    const time = new Date(openedAt).getTime();
    if (Number.isNaN(time) || time < cutoff) opened.delete(slotId);
  }
  if (opened.size <= MAX_ENTRIES) return;
  const oldest = [...opened.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  for (const [slotId] of oldest.slice(0, opened.size - MAX_ENTRIES)) opened.delete(slotId);
};

const parseEntries = (raw: string | null): OpenedEntry[] => {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { opened?: unknown };
    if (!Array.isArray(parsed.opened)) return [];
    return parsed.opened.flatMap((entry) => {
      if (!entry || typeof entry !== 'object') return [];
      const slotId = 'slotId' in entry && typeof entry.slotId === 'string' ? entry.slotId : '';
      const openedAt =
        'openedAt' in entry && typeof entry.openedAt === 'string' ? entry.openedAt : '';
      return slotId && openedAt ? [{ slotId, openedAt }] : [];
    });
  } catch {
    return [];
  }
};

/** Carga una vez. No pisa un toque que haya llegado mientras leía. */
export const loadPresenceOpened = async (): Promise<void> => {
  if (loaded) return;
  loaded = true;
  try {
    const entries = parseEntries(await AsyncStorage.getItem(STORAGE_KEY));
    for (const entry of entries) {
      if (!opened.has(entry.slotId)) opened.set(entry.slotId, entry.openedAt);
    }
    prune(new Date());
  } catch {
    // La memoria sigue valiendo si el disco falla.
  }
};

export const presenceOpenedSlotIds = (): string[] => [...opened.keys()];

export const rememberPresenceOpened = (slotId: string, at: Date = new Date()): void => {
  if (!slotId) return;
  opened.set(slotId, at.toISOString());
  prune(at);
};

export const persistPresenceOpened = (): Promise<void> =>
  runStorageTask([STORAGE_KEY], async () => {
    prune(new Date());
    const payload = {
      version: 1,
      opened: [...opened.entries()].map(([slotId, openedAt]) => ({ slotId, openedAt })),
    };
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  });

/** Limpia la memoria. Lo usan las pruebas para no arrastrar aperturas. */
export const resetPresenceOpenedMemory = (): void => {
  opened.clear();
  loaded = false;
};
