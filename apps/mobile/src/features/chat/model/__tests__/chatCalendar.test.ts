import { calendarContext, calendarIntent, calendarMenu } from '../chatCalendar';

const now = new Date(2026, 10, 25, 8);

it('abre el menú solo con una mención al final y no en correos', () => {
  expect(calendarMenu.test('Revisá @Cal')).toBe(true);
  expect(calendarMenu.test('foo@calendar')).toBe(false);
  expect(calendarMenu.test('Revisá @otro')).toBe(false);
});

it('distingue conversación general, chequeo explícito y preguntas ambiguas', () => {
  expect(calendarIntent('¿Cómo funciona Google Calendar?', false, undefined, now)).toBeNull();
  expect(calendarIntent('Organizá mi semana', false, undefined, now)).toBe('offer');
  expect(calendarIntent('Revisá mi calendario del mes', false, undefined, now)).toBe('clarify');
  expect(calendarIntent('Sin agenda', true, undefined, now)).toBeNull();
  expect(
    calendarIntent('Revisá el calendario y dame huecos esta semana', false, undefined, now),
  ).toMatchObject({ purpose: 'availability' });
  expect(calendarIntent('Cheka mi calendario esta semana', false, undefined, now)).toEqual(
    expect.objectContaining({
      purpose: 'events',
      range: expect.objectContaining({
        start: new Date(2026, 10, 23).toISOString(),
        end: new Date(2026, 10, 30).toISOString(),
      }),
    }),
  );
});

it('lee origen y destino al mover y respeta la semana del seguimiento', () => {
  const move = calendarIntent('Mové el evento del jueves al sábado', false, undefined, now);
  expect(move).toMatchObject({
    purpose: 'move',
    range: {
      start: new Date(2026, 10, 26).toISOString(),
      end: new Date(2026, 10, 29).toISOString(),
    },
  });
  const previous = calendarIntent('Revisá mi calendario esta semana', false, undefined, now);
  if (!previous || typeof previous === 'string') throw new Error('Falta la consulta de la semana');
  expect(calendarIntent('¿Y el jueves?', false, previous, now)).toMatchObject({
    purpose: 'events',
    range: {
      start: new Date(2026, 10, 26).toISOString(),
      end: new Date(2026, 10, 27).toISOString(),
    },
  });
  expect(calendarContext(previous, []).windows).toEqual([]);
});
