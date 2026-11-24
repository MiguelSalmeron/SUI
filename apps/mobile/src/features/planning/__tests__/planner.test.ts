import { DEFAULT_PLANNING_PREFERENCES } from '@sui/contracts';
import { buildAdaptivePlan, eventIntervals } from '../model/planner';
import { canPlaceBlock } from '../model/actions';
import type { Goal, GoogleEvent, Habit } from '@/shared/types/models';
const now = new Date(2026, 9, 9, 8);
const prefs = {
  ...DEFAULT_PLANNING_PREFERENCES,
  enabled: true,
  windows: [
    { day: 'fri' as const, startMinute: 540, endMinute: 720 },
    { day: 'sat' as const, startMinute: 540, endMinute: 720 },
  ],
};
const goal = (id: string, deadline = '2026-10-15'): Goal => ({
  id,
  title: id,
  deadline,
  completed: false,
  progress: 0,
  milestones: [],
  gravity: 'low',
  createdAt: '2026-10-01',
});
const event = (startHour: number, endHour: number): GoogleEvent => ({
  id: 'e',
  calendarId: 'primary',
  title: 'Reunión privada',
  date: '2026-10-09',
  startAt: new Date(2026, 9, 9, startHour).toISOString(),
  endAt: new Date(2026, 9, 9, endHour).toISOString(),
  allDay: false,
  type: 'event',
  source: 'google',
});
const input = () => ({
  goals: [goal('g1'), goal('g2'), goal('g3'), goal('g4')],
  habits: [] as Habit[],
  events: [] as GoogleEvent[],
  preferences: prefs,
  previous: [],
  now,
  checkIn: null,
  activeTarget: null,
});
it('asigna máximo diario y pasa resto a mañana sin alterar vencimientos', () => {
  const result = buildAdaptivePlan(input());
  expect(
    result.filter((block) => block.startAt && new Date(block.startAt).getDate() === 9),
  ).toHaveLength(3);
  expect(
    result.filter((block) => block.startAt && new Date(block.startAt).getDate() === 10),
  ).toHaveLength(1);
  expect(result.every((block) => block.durationMinutes === 25)).toBe(true);
});
it('conserva horarios válidos aunque aparezca otra tarea prioritaria', () => {
  const previous = buildAdaptivePlan(input());
  const result = buildAdaptivePlan({
    ...input(),
    goals: [goal('urgente', '2026-10-09'), ...input().goals],
    previous,
  });
  for (const old of previous)
    expect(result.find((block) => block.id === old.id)?.startAt).toBe(old.startAt);
  expect(buildAdaptivePlan({ ...input(), previous })).toEqual(previous);
});
it('reunión nueva mueve sólo bloques afectados, no eventos', () => {
  const previous = buildAdaptivePlan(input());
  const events = [event(9, 10)];
  const snapshot = JSON.stringify(events);
  const result = buildAdaptivePlan({ ...input(), events, previous });
  expect(result.find((block) => block.id === 'goal:g1')?.startAt).not.toBe(previous[0]?.startAt);
  expect(result.find((block) => block.id === 'goal:g4')?.startAt).toBe(previous[3]?.startAt);
  expect(JSON.stringify(events)).toBe(snapshot);
});
it('protege bloque fijado y sesión pausada ante choque', () => {
  const previous = buildAdaptivePlan(input()).map((block, index) => ({
    ...block,
    fixed: index === 0,
    status: index === 1 ? ('paused' as const) : block.status,
  }));
  const result = buildAdaptivePlan({ ...input(), previous, events: [event(9, 11)] });
  expect(result.find((block) => block.id === previous[0]?.id)?.startAt).toBe(previous[0]?.startAt);
  expect(result.find((block) => block.id === previous[1]?.id)?.startAt).toBe(previous[1]?.startAt);
});
it('sin espacio deja vencimiento y duración intactos', () => {
  const result = buildAdaptivePlan({
    ...input(),
    goals: [goal('hoy', '2026-10-09')],
    events: [event(8, 23)],
  });
  expect(result[0]).toMatchObject({ status: 'unscheduled', startAt: null, durationMinutes: 25 });
});
it('cero minutos declarados evita programar hoy', () => {
  const result = buildAdaptivePlan({
    ...input(),
    checkIn: {
      date: '2026-10-09',
      energy: 'low',
      availableMinutes: 0,
      recordedAt: now.toISOString(),
    },
  });
  expect(result.some((block) => block.startAt && new Date(block.startAt).getDate() === 9)).toBe(
    false,
  );
});
it('hábitos respetan frecuencia y cada ocurrencia tiene ID propio', () => {
  const habit: Habit = {
    id: 'h',
    title: 'Hábito',
    completed: false,
    frequency: ['fri', 'sat'],
    streak: 0,
    createdAt: '2026-10-01',
    plannedTime: '10:00',
  };
  const result = buildAdaptivePlan({ ...input(), goals: [], habits: [habit] });
  expect(new Set(result.map((block) => block.id)).size).toBe(result.length);
  expect(result.map((block) => block.occurrenceDate)).toEqual([
    '2026-10-09',
    '2026-10-10',
    '2026-10-16',
  ]);
});
it('eventos transparentes no bloquean; todo el día sí', () => {
  expect(eventIntervals([{ ...event(9, 10), transparency: 'transparent' }])).toEqual([]);
  const result = buildAdaptivePlan({
    ...input(),
    goals: [goal('g', '2026-10-09')],
    events: [
      {
        ...event(9, 10),
        allDay: true,
        startAt: '2026-10-09T00:00:00',
        endAt: '2026-10-09T00:00:00',
      },
    ],
  });
  expect(result[0]?.status).toBe('unscheduled');
});
it('cambio manual rechaza choques y días protegidos', () => {
  const blocks = buildAdaptivePlan(input());
  expect(
    canPlaceBlock(blocks[0]!, new Date(2026, 9, 9, 9), blocks, [event(9, 10)], prefs, now),
  ).toBe(false);
  expect(canPlaceBlock(blocks[0]!, new Date(2026, 9, 11, 9), blocks, [], prefs, now)).toBe(false);
});

it('intervalos conservan offset horario y cubren medianoche', () => {
  const interval = eventIntervals([
    { ...event(9, 10), startAt: '2026-10-09T23:30:00-06:00', endAt: '2026-10-10T01:00:00-06:00' },
  ])[0]!;
  expect(interval).toEqual({
    start: Date.parse('2026-10-10T05:30:00Z'),
    end: Date.parse('2026-10-10T07:00:00Z'),
  });
});
