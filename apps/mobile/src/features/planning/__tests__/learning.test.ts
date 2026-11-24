import { DEFAULT_PLANNING_PREFERENCES, type LearningFact } from '@sui/contracts';
import { analyzeLearning } from '../model/learning';
import { makePlanningContext } from '../model/context';
const now = Date.parse('2026-10-09T12:00:00Z');
const facts: LearningFact[] = [1, 2, 3, 4, 5].map((id) => ({
  id: String(id),
  kind: 'completed',
  occurredAt: `2026-10-0${id}T10:00:00Z`,
  localDate: `2026-10-0${id}`,
  localHour: 10,
  durationMinutes: 15,
  subjectKind: 'goal',
}));
it('evidencia repetida propone, no muta preferencias', () => {
  const prefs = { ...DEFAULT_PLANNING_PREFERENCES };
  expect(analyzeLearning(facts, prefs, now)).toEqual([
    { kind: 'period', value: 'morning', samples: 5 },
    { kind: 'duration', value: 15, samples: 5 },
  ]);
  expect(prefs.durationMinutes).toBe(25);
  expect(prefs.preferredPeriod).toBeNull();
});
it('sin evidencia suficiente o aprendizaje apagado no infiere', () => {
  expect(analyzeLearning(facts.slice(0, 4), DEFAULT_PLANNING_PREFERENCES, now)).toEqual([]);
  expect(
    analyzeLearning(facts, { ...DEFAULT_PLANNING_PREFERENCES, learningEnabled: false }, now),
  ).toEqual([]);
});
it('rechazo evita misma sugerencia por treinta días', () => {
  expect(
    analyzeLearning(
      facts,
      {
        ...DEFAULT_PLANNING_PREFERENCES,
        rejectedUntil: { period: '2026-11-01', duration: '2026-11-01' },
      },
      now,
    ),
  ).toEqual([]);
});
it('check-in de ayer caduca; snapshot distingue fuente y no lleva hechos', () => {
  const context = makePlanningContext(
    DEFAULT_PLANNING_PREFERENCES,
    [],
    { date: '2026-10-01', energy: 'low', availableMinutes: 10, recordedAt: '2026-10-01' },
    new Date(now),
    false,
  );
  expect(context.checkIn).toBeNull();
  expect(context.preferences.source).toBe('declared');
  expect(context).not.toHaveProperty('facts');
});
