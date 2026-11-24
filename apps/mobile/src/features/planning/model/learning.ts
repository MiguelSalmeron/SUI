import type { LearningFact, PlanningPeriod, PlanningPreferences } from '@sui/contracts';
export interface LearningSuggestion {
  kind: 'period' | 'duration';
  value: PlanningPeriod | number;
  samples: number;
}
export function analyzeLearning(
  facts: LearningFact[],
  preferences: PlanningPreferences,
  now: number,
): LearningSuggestion[] {
  if (!preferences.learningEnabled) return [];
  const completed = facts.filter(
    (fact) =>
      fact.kind === 'completed' &&
      Date.parse(fact.occurredAt) >= now - 30 * 86400000 &&
      Date.parse(fact.occurredAt) <= now,
  );
  const result: LearningSuggestion[] = [];
  if (
    completed.length >= 5 &&
    new Set(completed.map((fact) => fact.localDate)).size >= 3 &&
    !(Date.parse(preferences.rejectedUntil.period ?? '') > now)
  ) {
    const counts: Record<PlanningPeriod, number> = { morning: 0, afternoon: 0, evening: 0 };
    for (const fact of completed)
      counts[fact.localHour < 12 ? 'morning' : fact.localHour < 17 ? 'afternoon' : 'evening'] += 1;
    const best = (Object.keys(counts) as PlanningPeriod[]).sort(
      (a, b) => counts[b] - counts[a],
    )[0]!;
    if (counts[best] / completed.length >= 0.6 && best !== preferences.preferredPeriod)
      result.push({ kind: 'period', value: best, samples: completed.length });
  }
  const durations = completed
    .filter((fact) => fact.durationMinutes > 0)
    .map((fact) => fact.durationMinutes)
    .sort((a, b) => a - b);
  if (durations.length >= 5 && !(Date.parse(preferences.rejectedUntil.duration ?? '') > now)) {
    const mid = Math.floor(durations.length / 2);
    const median = Math.max(
      1,
      Math.round(
        durations.length % 2 ? durations[mid]! : (durations[mid - 1]! + durations[mid]!) / 2,
      ),
    );
    if (median !== preferences.durationMinutes)
      result.push({ kind: 'duration', value: median, samples: durations.length });
  }
  return result;
}
