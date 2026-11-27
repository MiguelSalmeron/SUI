import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  canShowSuiBubble,
  dismissSuiBubble,
  loadSuiBubbleDay,
  rememberSuiBubble,
} from '../suiBubbleStorage';

const today = '2026-10-07';
beforeEach(async () => {
  await AsyncStorage.clear();
});

it('descarte sobrevive recarga, apaga todos los tipos hoy, mañana permite de nuevo', async () => {
  await rememberSuiBubble(today, 'carga_alta');
  await dismissSuiBubble(today);
  const saved = await loadSuiBubbleDay(today);
  expect(canShowSuiBubble(saved, 'carga_alta')).toBe(false);
  expect(canShowSuiBubble(saved, 'celebracion')).toBe(false);
  expect(canShowSuiBubble(await loadSuiBubbleDay('2026-10-08'), 'carga_alta')).toBe(true);
});

it('reentradas no suman avisos; máximo tres sugerencias por día, sin títulos persistidos', async () => {
  await rememberSuiBubble(today, 'carga_alta');
  await rememberSuiBubble(today, 'carga_alta');
  await rememberSuiBubble(today, 'oportunidad');
  const saved = await rememberSuiBubble(today, 'celebracion');
  expect(saved.shown).toHaveLength(3);
  expect(canShowSuiBubble(saved, 'oportunidad')).toBe(false);
  expect(canShowSuiBubble(saved, 'carga_alta')).toBe(false);
  expect(await rememberSuiBubble(today, 'oportunidad')).toEqual(saved);
  expect(Object.keys(saved).sort()).toEqual(['dayKey', 'dismissed', 'shown']);
});

it('serializa lectura/mostrar/descarte concurrentes sin revivir burbuja', async () => {
  await Promise.all([
    rememberSuiBubble(today, 'oportunidad'),
    dismissSuiBubble(today),
    rememberSuiBubble(today, 'celebracion'),
  ]);
  expect(await loadSuiBubbleDay(today)).toMatchObject({ dismissed: true, shown: ['oportunidad'] });
});

it('tolera JSON inválido y tipos desconocidos sin perder descarte válido', async () => {
  await AsyncStorage.setItem('sui-home-bubble-v1', '{');
  expect(await loadSuiBubbleDay(today)).toEqual({ dayKey: today, dismissed: false, shown: [] });
  await AsyncStorage.setItem(
    'sui-home-bubble-v1',
    JSON.stringify({
      dayKey: today,
      dismissed: true,
      shown: ['raro', 'oportunidad', 'oportunidad'],
    }),
  );
  expect(await loadSuiBubbleDay(today)).toEqual({
    dayKey: today,
    dismissed: true,
    shown: ['oportunidad', 'oportunidad'],
  });
});

it('volver a tipo anterior consume otra sugerencia; no permite alternancias ilimitadas', async () => {
  await rememberSuiBubble(today, 'carga_alta');
  await rememberSuiBubble(today, 'oportunidad');
  const saved = await rememberSuiBubble(today, 'carga_alta');
  expect(saved.shown).toEqual(['carga_alta', 'oportunidad', 'carga_alta']);
  expect(canShowSuiBubble(saved, 'oportunidad')).toBe(false);
  expect(canShowSuiBubble(saved, 'carga_alta')).toBe(true);
});

it('los mensajes de vínculo se dicen una sola vez al día', async () => {
  for (const kind of ['regreso', 'memoria', 'racha'] as const) {
    const saved = await rememberSuiBubble(today, kind);
    // Reentrar a Inicio no repite el recuerdo ni el saludo.
    expect(canShowSuiBubble(saved, kind)).toBe(false);
  }
});

it('mañana los mensajes de vínculo vuelven a estar disponibles', async () => {
  await rememberSuiBubble(today, 'memoria');
  expect(canShowSuiBubble(await loadSuiBubbleDay('2026-10-08'), 'memoria')).toBe(true);
});
