import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  emptyDailyMood,
  emptyPromptMeta,
  loadDailyMood,
  MOOD_ASK_EVERY_DAYS,
  MOOD_QUIET_AFTER_DECLINES,
  noteMoodAsked,
  parseDailyMood,
  rememberDailyMood,
  shouldAskDailyMood,
  skipDailyMood,
  SUI_DAILY_MOOD_STORAGE_KEY,
} from '../dailyMoodStore';

const today = '2026-11-27';

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('ánimo del día', () => {
  it('un día viejo equivale a no haber elegido', () => {
    expect(parseDailyMood({ dayKey: '2026-11-26', mood: 'low' }, today)).toEqual(
      emptyDailyMood(today),
    );
  });

  it('descarta valores raros sin romper', () => {
    expect(parseDailyMood({ dayKey: today, mood: 'eufórico' }, today)).toMatchObject({
      mood: null,
      skipped: false,
    });
    expect(parseDailyMood('nada', today)).toEqual(emptyDailyMood(today));
  });

  it('pregunta si no eligió ni declinó, respetando la cadencia', () => {
    expect(shouldAskDailyMood(emptyDailyMood(today), today)).toBe(true);
    expect(shouldAskDailyMood({ dayKey: today, mood: 'low', skipped: false }, today)).toBe(false);
    expect(shouldAskDailyMood({ dayKey: today, mood: null, skipped: true }, today)).toBe(false);
    // Se preguntó ayer: todavía no toca.
    expect(
      shouldAskDailyMood(emptyDailyMood(today), today, {
        lastAskedOn: '2026-11-26',
        declinesInARow: 0,
      }),
    ).toBe(false);
    expect(
      shouldAskDailyMood(emptyDailyMood(today), today, {
        lastAskedOn: '2026-11-24',
        declinesInARow: 0,
      }),
    ).toBe(true);
  });

  it('dos «hoy no» seguidos silencian la pregunta dos semanas', () => {
    expect(MOOD_QUIET_AFTER_DECLINES).toBeGreaterThan(MOOD_ASK_EVERY_DAYS);
    expect(
      shouldAskDailyMood(emptyDailyMood(today), today, {
        lastAskedOn: '2026-11-20',
        declinesInARow: 2,
      }),
    ).toBe(false);
    expect(
      shouldAskDailyMood(emptyDailyMood(today), today, {
        lastAskedOn: '2026-11-01',
        declinesInARow: 2,
      }),
    ).toBe(true);
  });

  it('guarda elección y cadencia en una sola clave', async () => {
    await rememberDailyMood('low', today);
    expect(await AsyncStorage.getAllKeys()).toEqual([SUI_DAILY_MOOD_STORAGE_KEY]);
    await expect(loadDailyMood(today)).resolves.toEqual({
      entry: { dayKey: today, mood: 'low', skipped: false },
      meta: { lastAskedOn: today, declinesInARow: 0 },
    });
  });

  it('declinar suma y elegir después limpia el contador', async () => {
    await noteMoodAsked(today);
    await skipDailyMood(today);
    let snapshot = await loadDailyMood(today);
    expect(snapshot.entry).toEqual({ dayKey: today, mood: null, skipped: true });
    expect(snapshot.meta.declinesInARow).toBe(1);

    await rememberDailyMood('steady', today);
    snapshot = await loadDailyMood(today);
    expect(snapshot.meta.declinesInARow).toBe(0);
  });

  it('tolera JSON roto y metadatos inválidos', async () => {
    await AsyncStorage.setItem(SUI_DAILY_MOOD_STORAGE_KEY, '{');
    await expect(loadDailyMood(today)).resolves.toEqual({
      entry: emptyDailyMood(today),
      meta: emptyPromptMeta,
    });
    await AsyncStorage.setItem(
      SUI_DAILY_MOOD_STORAGE_KEY,
      JSON.stringify({ dayKey: today, meta: { declinesInARow: 'x' } }),
    );
    const snapshot = await loadDailyMood(today);
    expect(snapshot.meta.declinesInARow).toBe(0);
  });
});
