import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearSuiMemory,
  loadSuiMemory,
  rememberSuiCompletion,
  rememberSuiVisit,
} from '../suiMemoryStore';
import { SUI_MEMORY_STORAGE_KEY } from '../suiMemory';

describe('almacenamiento de la memoria de Sui', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('usa una sola clave y guarda un hecho neutro sin PII', async () => {
    const now = new Date(2026, 10, 26, 19, 0);
    await rememberSuiCompletion({
      kind: 'habit',
      title: 'Leer diez páginas',
      now,
      streak: 5,
    });

    const keys = await AsyncStorage.getAllKeys();
    expect(keys).toEqual([SUI_MEMORY_STORAGE_KEY]);
    const raw = (await AsyncStorage.getItem(SUI_MEMORY_STORAGE_KEY)) ?? '';
    expect(JSON.parse(raw)).toMatchObject({
      lastKind: 'habit',
      lastTitle: 'Leer diez páginas',
      lastCompletedOn: '2026-11-26',
      streak: 5,
    });
    // Nada de estado de ánimo, chat ni identificadores.
    expect(raw).not.toContain('uid');
    expect(raw).not.toContain('messages');
  });

  it('tolera JSON roto y devuelve memoria vacía', async () => {
    await AsyncStorage.setItem(SUI_MEMORY_STORAGE_KEY, '{no-json');
    await expect(loadSuiMemory(new Date(2026, 10, 27))).resolves.toMatchObject({
      lastTitle: null,
      lastKind: null,
    });
  });

  it('marca la visita una sola vez por día', async () => {
    const now = new Date(2026, 10, 26, 9, 0);
    await rememberSuiVisit(now);
    const first = await AsyncStorage.getItem(SUI_MEMORY_STORAGE_KEY);
    await rememberSuiVisit(now);
    const second = await AsyncStorage.getItem(SUI_MEMORY_STORAGE_KEY);
    expect(second).toBe(first);
  });

  it('clear borra la clave sin dejar restos', async () => {
    await rememberSuiVisit(new Date(2026, 10, 26, 9, 0));
    await clearSuiMemory();
    expect(await AsyncStorage.getAllKeys()).toEqual([]);
  });
});
