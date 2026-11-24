import type { DayOfWeek } from './productivity';

export type PlanningPeriod = 'morning' | 'afternoon' | 'evening';
export interface PlanningWindow {
  day: DayOfWeek;
  startMinute: number;
  endMinute: number;
}
export interface PlanningPreferences {
  enabled: boolean;
  learningEnabled: boolean;
  chatContextEnabled: boolean;
  windows: PlanningWindow[];
  restDays: DayOfWeek[];
  maxBlocksPerDay: number;
  durationMinutes: number;
  breakMinutes: number;
  preferredPeriod: PlanningPeriod | null;
  rejectedUntil: Partial<Record<'period' | 'duration', string>>;
}
export interface LearningFact {
  id: string;
  kind: 'started' | 'completed' | 'paused' | 'moved' | 'corrected';
  occurredAt: string;
  localDate: string;
  localHour: number;
  durationMinutes: number;
  subjectKind: 'goal' | 'habit' | 'milestone' | 'free';
}
export interface AdaptiveProfile {
  schemaVersion: 1;
  revision: number;
  generation: number;
  preferences: PlanningPreferences;
  facts: LearningFact[];
  receipts: string[];
}
export interface AdaptiveProfileSyncRequest {
  mutationId: string;
  baseRevision: number;
  generation: number;
  basePreferences: PlanningPreferences;
  patch: Partial<PlanningPreferences>;
  facts: LearningFact[];
  reset: boolean;
}
export interface AdaptiveProfileSyncResponse {
  profile: AdaptiveProfile;
  conflicts: (keyof PlanningPreferences)[];
  generationChanged: boolean;
}
export const DEFAULT_PLANNING_PREFERENCES: PlanningPreferences = {
  enabled: false,
  learningEnabled: true,
  chatContextEnabled: true,
  windows: [],
  restDays: [],
  maxBlocksPerDay: 3,
  durationMinutes: 25,
  breakMinutes: 5,
  preferredPeriod: null,
  rejectedUntil: {},
};
export const emptyAdaptiveProfile = (): AdaptiveProfile => ({
  schemaVersion: 1,
  revision: 0,
  generation: 0,
  preferences: { ...DEFAULT_PLANNING_PREFERENCES, windows: [], restDays: [], rejectedUntil: {} },
  facts: [],
  receipts: [],
});
const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const obj = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const dateKey = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
export function parsePlanningPreferences(value: unknown): PlanningPreferences | null {
  if (
    !obj(value) ||
    Object.keys(value).some(
      (key) => !Object.prototype.hasOwnProperty.call(DEFAULT_PLANNING_PREFERENCES, key),
    )
  )
    return null;
  if (
    ['enabled', 'learningEnabled', 'chatContextEnabled'].some(
      (key) => typeof value[key] !== 'boolean',
    )
  )
    return null;
  if (
    !integer(value.maxBlocksPerDay, 1, 3) ||
    !integer(value.durationMinutes, 1, 180) ||
    !integer(value.breakMinutes, 0, 60)
  )
    return null;
  if (
    value.preferredPeriod !== null &&
    !['morning', 'afternoon', 'evening'].includes(String(value.preferredPeriod))
  )
    return null;
  if (
    !Array.isArray(value.windows) ||
    value.windows.length > 21 ||
    !value.windows.every(
      (window) =>
        obj(window) &&
        Object.keys(window).every((key) => ['day', 'startMinute', 'endMinute'].includes(key)) &&
        days.includes(String(window.day)) &&
        integer(window.startMinute, 0, 1439) &&
        integer(window.endMinute, 1, 1440) &&
        window.startMinute < window.endMinute,
    )
  )
    return null;
  if (value.enabled && !value.windows.length) return null;
  if (
    !Array.isArray(value.restDays) ||
    value.restDays.length > 7 ||
    !value.restDays.every((day) => days.includes(String(day)))
  )
    return null;
  if (
    !obj(value.rejectedUntil) ||
    Object.entries(value.rejectedUntil).some(
      ([key, date]) =>
        !['period', 'duration'].includes(key) ||
        typeof date !== 'string' ||
        !Number.isFinite(Date.parse(date)),
    )
  )
    return null;
  return value as unknown as PlanningPreferences;
}
export function parseLearningFact(value: unknown): LearningFact | null {
  if (
    !obj(value) ||
    Object.keys(value).some(
      (key) =>
        ![
          'id',
          'kind',
          'occurredAt',
          'localDate',
          'localHour',
          'durationMinutes',
          'subjectKind',
        ].includes(key),
    )
  )
    return null;
  if (
    typeof value.id !== 'string' ||
    !/^[\w:.-]{1,160}$/.test(value.id) ||
    !['started', 'completed', 'paused', 'moved', 'corrected'].includes(String(value.kind)) ||
    typeof value.occurredAt !== 'string' ||
    !Number.isFinite(Date.parse(value.occurredAt)) ||
    !dateKey(value.localDate) ||
    !integer(value.localHour, 0, 23) ||
    typeof value.durationMinutes !== 'number' ||
    !Number.isFinite(value.durationMinutes) ||
    value.durationMinutes < 0 ||
    value.durationMinutes > 180 ||
    !['goal', 'habit', 'milestone', 'free'].includes(String(value.subjectKind))
  )
    return null;
  return value as unknown as LearningFact;
}
export function parseAdaptiveProfile(value: unknown): AdaptiveProfile | null {
  if (
    !obj(value) ||
    Object.keys(value).some(
      (key) =>
        !['schemaVersion', 'revision', 'generation', 'preferences', 'facts', 'receipts'].includes(
          key,
        ),
    ) ||
    value.schemaVersion !== 1 ||
    !integer(value.revision, 0, Number.MAX_SAFE_INTEGER) ||
    !integer(value.generation, 0, Number.MAX_SAFE_INTEGER) ||
    !parsePlanningPreferences(value.preferences) ||
    !Array.isArray(value.facts) ||
    value.facts.length > 500 ||
    !value.facts.every(parseLearningFact) ||
    !Array.isArray(value.receipts) ||
    value.receipts.length > 100 ||
    !value.receipts.every((id) => typeof id === 'string' && /^[\w:.-]{1,160}$/.test(id))
  )
    return null;
  return value as unknown as AdaptiveProfile;
}
export function parseAdaptiveProfileSyncRequest(value: unknown): AdaptiveProfileSyncRequest | null {
  if (
    !obj(value) ||
    Object.keys(value).some(
      (key) =>
        ![
          'mutationId',
          'baseRevision',
          'generation',
          'basePreferences',
          'patch',
          'facts',
          'reset',
        ].includes(key),
    )
  )
    return null;
  if (
    typeof value.mutationId !== 'string' ||
    !/^[\w:.-]{1,160}$/.test(value.mutationId) ||
    !integer(value.baseRevision, 0, Number.MAX_SAFE_INTEGER) ||
    !integer(value.generation, 0, Number.MAX_SAFE_INTEGER) ||
    !parsePlanningPreferences(value.basePreferences) ||
    !obj(value.patch) ||
    !parsePlanningPreferences({
      ...(value.basePreferences as PlanningPreferences),
      ...value.patch,
    }) ||
    !Array.isArray(value.facts) ||
    value.facts.length > 500 ||
    !value.facts.every(parseLearningFact) ||
    typeof value.reset !== 'boolean'
  )
    return null;
  return value as unknown as AdaptiveProfileSyncRequest;
}
export function retainLearningFacts(facts: LearningFact[], now: number): LearningFact[] {
  return [
    ...new Map(
      facts
        .filter(
          (fact) =>
            Date.parse(fact.occurredAt) >= now - 30 * 86400000 &&
            Date.parse(fact.occurredAt) <= now + 300000,
        )
        .map((fact) => [fact.id, fact]),
    ).values(),
  ]
    .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id))
    .slice(-500);
}
