import {
  checkInForToday,
  restrictBlocksToAvailableMinutes,
  type ScheduledBlock,
} from '../model/planner';

const TODAY = '2026-10-21';

const checkIn = (overrides: Partial<Parameters<typeof checkInForToday>[0]> = {}) => ({
  date: TODAY,
  energy: 'normal' as 'low' | 'normal' | 'high',
  availableMinutes: null as number | null,
  recordedAt: '2026-10-21T09:00:00.000Z',
  ...overrides,
});

// Fábrica mínima: al helper sólo le importan startAt y durationMinutes; el
// shape completo existe porque el store ya valida cada bloque al entrar.
const block = (
  id: string,
  durationMinutes: number,
  overrides: Partial<ScheduledBlock> = {},
): ScheduledBlock => ({
  id,
  occurrenceDate: TODAY,
  startAt: `2026-10-21T10:00:00.000Z`,
  endAt: null,
  durationMinutes,
  status: 'scheduled',
  fixed: false,
  reason: 'initial',
  step: {
    id,
    target: { kind: 'goal', goalId: `goal-${id}` },
    title: `Paso ${id}`,
    reasonKey: 'home.plan.reason.dueToday',
    blockMinutes: durationMinutes,
  },
  ...overrides,
});

describe('checkInForToday', () => {
  it('devuelve null si no hay check-in o si corresponde a otro día (caducidad)', () => {
    expect(checkInForToday(null, TODAY)).toBeNull();
    expect(checkInForToday(checkIn({ date: '2026-10-20' }), TODAY)).toBeNull();
  });

  it('traduce la energía y el cubo de espacio disponibles', () => {
    expect(checkInForToday(checkIn(), TODAY)).toEqual({
      energy: 'normal',
      availableTime: null,
      declaredMinutes: null,
    });
    expect(checkInForToday(checkIn({ energy: 'low' }), TODAY)).toMatchObject({ energy: 'low' });
    expect(checkInForToday(checkIn({ availableMinutes: 15 }), TODAY)).toMatchObject({
      availableTime: 30,
      declaredMinutes: 15,
    });
    expect(checkInForToday(checkIn({ availableMinutes: 60 }), TODAY)).toMatchObject({
      availableTime: 60,
    });
    expect(checkInForToday(checkIn({ availableMinutes: 90 }), TODAY)).toMatchObject({
      availableTime: 120,
    });
    expect(checkInForToday(checkIn({ availableMinutes: 800 }), TODAY)).toMatchObject({
      availableTime: 120,
    });
  });

  it('cero minutos declara el espacio mínimo pero marca la restricción en cero', () => {
    const window = checkInForToday(checkIn({ availableMinutes: 0 }), TODAY);
    expect(window).toMatchObject({ declaredMinutes: 0, availableTime: 30 });
  });

  it('un check-in corrupto no abre el plan: se descarta defensivamente', () => {
    expect(checkInForToday(checkIn({ energy: 'infinite' as never }), TODAY)).toBeNull();
  });
});

describe('restrictBlocksToAvailableMinutes', () => {
  it('acumula bloques hasta cruzar el tope declarado', () => {
    const blocks = [block('a', 25), block('b', 45), block('c', 25)];
    expect(restrictBlocksToAvailableMinutes(blocks, 30).map((item) => item.id)).toEqual(['a']);
    expect(restrictBlocksToAvailableMinutes(blocks, 70).map((item) => item.id)).toEqual(['a', 'b']);
    expect(restrictBlocksToAvailableMinutes(blocks, 95)).toHaveLength(3);
  });

  it('sin declaración, sin tope y sin tocar la lista', () => {
    const blocks = [block('a', 25)];
    expect(restrictBlocksToAvailableMinutes(blocks, null)).toBe(blocks);
  });

  it('los bloques sin espacio no entran cuando hay tope declarado', () => {
    const blocks = [block('a', 25), block('b', 25, { startAt: null, status: 'unscheduled' })];
    expect(restrictBlocksToAvailableMinutes(blocks, 30).map((item) => item.id)).toEqual(['a']);
  });

  it('cero minutos no deja bloques aunque una micro-acción cupiera por hora', () => {
    const blocks = [block('a', 15)];
    expect(restrictBlocksToAvailableMinutes(blocks, 0)).toEqual([]);
  });
});
