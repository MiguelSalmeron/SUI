import { translations } from '@/shared/i18n/translations';
import type { Goal, Habit, TimelineItem } from '@/shared/types/models';
import { buildDayPlan } from '../dayPlan';
import { selectSuiContext, type SuiContextInput } from '../suiContext';

const now = new Date(2026, 9, 7, 10);
const goals: Goal[] = Array.from({ length: 6 }, (_, i) => ({
  id: `g${i}`,
  title: `Proyecto ${i}`,
  deadline: '2026-10-07',
  progress: 0,
  milestones: [],
  completed: false,
  gravity: 'low',
  createdAt: '2026-10-01',
}));
const timelineItems: TimelineItem[] = goals.map((goal) => ({
  id: goal.id,
  originalId: goal.id,
  title: goal.title,
  date: '2026-10-07',
  origin: 'goal',
  completed: false,
}));
const input = (patch: Partial<SuiContextInput> = {}): SuiContextInput => {
  const data = { goals, habits: [], timelineItems, now, ...patch };
  return {
    ...data,
    dayPlan:
      patch.dayPlan ??
      buildDayPlan({
        ...data,
        goals: [...data.goals],
        habits: [...data.habits],
        energy: 'normal',
        availableTime: null,
      }),
  };
};

it('sin metas ni hábitos no muestra burbuja aunque Calendar tenga datos', () => {
  expect(
    selectSuiContext(
      input({
        goals: [],
        habits: [],
        timelineItems: [{ ...timelineItems[0], origin: 'google_calendar' }],
      }),
    ),
  ).toBeNull();
});

it('agrupa seis pendientes en una carga alta con una sola microacción', () => {
  expect(selectSuiContext(input())).toMatchObject({
    kind: 'carga_alta',
    values: { pending: 6, minutes: 15, title: 'Proyecto 0' },
  });
});

it('cuenta sujetos de hoy una sola vez; ignora eventos, fechas ajenas y referencias borradas', () => {
  const foreign: TimelineItem[] = [
    { ...timelineItems[0], origin: 'google_calendar' },
    { ...timelineItems[0], originalId: 'borrado' },
    ...timelineItems.map((item) => ({ ...item, date: '2026-10-08' })),
  ];
  expect(
    selectSuiContext(input({ timelineItems: [timelineItems[0], timelineItems[0], ...foreign] }))
      ?.kind,
  ).toBe('oportunidad');
});

it('celebra tres de cuatro; ningún evento externo cuenta como avance', () => {
  const done = timelineItems.slice(0, 4).map((item, i) => ({ ...item, completed: i < 3 }));
  expect(selectSuiContext(input({ timelineItems: done }))).toMatchObject({
    kind: 'celebracion',
    values: { done: 3, total: 4 },
  });
  expect(
    selectSuiContext(
      input({ timelineItems: done.map((item) => ({ ...item, origin: 'google_calendar' })) }),
    )?.kind,
  ).toBe('oportunidad');
});

it('no propone metas completadas ni planes obsoletos', () => {
  expect(
    selectSuiContext(
      input({
        goals: goals.map((goal) => ({ ...goal, completed: true })),
        dayPlan: input().dayPlan,
        timelineItems: [],
      }),
    ),
  ).toBeNull();
});

it.each([6, 20, 23])('sin señal de carga ni avance no inventa oportunidad a las %i', (hour) => {
  expect(
    selectSuiContext(input({ timelineItems: [], now: new Date(2026, 9, 7, hour) })),
  ).toBeNull();
});

it('clima demo sólo deriva de hábito con horario real; no usa horas asignadas por agenda', () => {
  const habit: Habit = {
    id: 'h',
    title: 'Caminar',
    completed: false,
    frequency: 'daily',
    streak: 0,
    createdAt: '2026-10-01',
    plannedTime: '17:00',
  };
  const data = input({
    goals: [],
    habits: [habit],
    timelineItems: [],
    now: new Date(2026, 9, 7, 16),
  });
  expect(selectSuiContext(data)?.kind).toBe('clima_demo');
  expect(selectSuiContext({ ...data, habits: [{ ...habit, plannedTime: undefined }] })?.kind).toBe(
    'oportunidad',
  );
});

it('selector puro no muta entrada, no consulta reloj global', () => {
  const data = input();
  const snapshot = JSON.stringify(data);
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => {
    throw new Error('Reloj global prohibido');
  });
  try {
    expect(selectSuiContext(data)).toEqual(selectSuiContext(data));
  } finally {
    clock.mockRestore();
  }
  expect(JSON.stringify(data)).toBe(snapshot);
  expect(selectSuiContext({ ...data, now: new Date(NaN) })).toBeNull();
});

it('copy y drafts ES/EN resuelven todos los params sin afirmar clima real', () => {
  const habit: Habit = {
    id: 'h',
    title: 'Caminar',
    completed: false,
    frequency: 'daily',
    streak: 0,
    createdAt: '2026-10-01',
    plannedTime: '17:00',
  };
  const cases = [
    input(),
    input({ timelineItems: [] }),
    input({
      timelineItems: timelineItems.slice(0, 4).map((item, i) => ({ ...item, completed: i < 3 })),
    }),
    input({ goals: [], habits: [habit], timelineItems: [], now: new Date(2026, 9, 7, 16) }),
  ];
  expect(new Set(cases.map((data) => selectSuiContext(data)?.kind)).size).toBe(4);
  for (const data of cases) {
    const result = selectSuiContext(data)!;
    for (const locale of ['es', 'en'] as const) {
      for (const key of [result.messageKey, result.draftKey]) {
        const text = translations[locale][key];
        expect(text).toBeTruthy();
        for (const [, param] of text.matchAll(/\{(\w+)\}/g))
          expect(result.values).toHaveProperty(param);
      }
    }
  }
});
