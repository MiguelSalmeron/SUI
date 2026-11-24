import { isEstimatedMinutes, isPlannedTime } from '@sui/contracts';
import { applyDailyReset, localDateKey, normalizeStreak } from '../model/homeStorage';
import { computeTotalXp, makeSnapshot, upsertSnapshot } from '../model/gamification';
import { getCurrentPreferences } from '@/shared/preferences/useSettingsStore';
import type { ProductivityData } from '../sync/syncTypes';
import type { ProductivityState } from './productivityState';

/**
 * Traducciones entre el estado del store y el modelo de dominio.
 *
 * Se separan del ensamblado del store porque las comparten la hidratación
 * local, el sync y el merge de nube: los tres necesitan la misma normalización
 * antes de escribir en el estado.
 */

export const toProductivityData = (state: ProductivityState): ProductivityData => ({
  goals: state.goals,
  habits: state.habits,
  lastResetDate: state.lastResetDate,
  streakCount: state.streak,
  lastCompletedDate: state.lastCompletedDate,
  weeklyHistory: state.weeklyHistory,
  totalXp: state.totalXp,
  preferences: getCurrentPreferences(),
});

/**
 * Repara datos que vienen de disco o de la nube antes de mostrarlos: aplica el
 * corte diario pendiente, rellena preferencias de mirror ausentes y recalcula
 * el XP cuando el guardado no lo trae explícito.
 */
export const normalizeLoadedData = (data: ProductivityData): ProductivityData => {
  let weeklyHistory = [...data.weeklyHistory];
  const todayKey = localDateKey();
  const goals = data.goals.map((goal) => ({
    ...goal,
    milestones: goal.milestones.map((step) => {
      const { estimatedMinutes, ...rest } = step;
      return isEstimatedMinutes(estimatedMinutes) ? { ...rest, estimatedMinutes } : rest;
    }),
    mirrorToGoogle: goal.mirrorToGoogle ?? true,
  }));
  const habits = data.habits.map((habit) => ({
    ...habit,
    plannedTime: isPlannedTime(habit.plannedTime) ? habit.plannedTime : undefined,
    mirrorToGoogle: habit.mirrorToGoogle ?? false,
  }));
  if (data.lastResetDate && data.lastResetDate !== todayKey) {
    weeklyHistory = upsertSnapshot(weeklyHistory, makeSnapshot(goals, habits, data.lastResetDate));
  }
  const reset = applyDailyReset(goals, habits, data.lastResetDate);
  weeklyHistory = upsertSnapshot(weeklyHistory, makeSnapshot(reset.goals, reset.habits, todayKey));
  const explicitXp = typeof data.totalXp === 'number' ? data.totalXp : 0;
  const totalXp = explicitXp > 0 ? explicitXp : computeTotalXp(weeklyHistory);
  return {
    ...data,
    goals: reset.goals,
    habits: reset.habits,
    lastResetDate: reset.todayKey,
    streakCount: normalizeStreak({
      streakCount: data.streakCount,
      lastCompletedDate: data.lastCompletedDate,
    }),
    weeklyHistory,
    totalXp,
  };
};

/** Traduce el modelo de dominio a los campos de datos del store. */
export const statePatch = (data: ProductivityData) => ({
  goals: data.goals,
  habits: data.habits,
  streak: data.streakCount,
  lastCompletedDate: data.lastCompletedDate,
  lastResetDate: data.lastResetDate,
  weeklyHistory: data.weeklyHistory,
  totalXp: data.totalXp,
});

const sameValue = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

const mergeChangedEntities = <T>(
  base: T[],
  current: T[],
  remote: T[],
  id: (value: T) => string,
): T[] => {
  const before = new Map(base.map((item) => [id(item), item]));
  const latest = new Map(current.map((item) => [id(item), item]));
  const merged = new Map(remote.map((item) => [id(item), item]));
  for (const key of before.keys()) if (!latest.has(key)) merged.delete(key);
  for (const [key, item] of latest) if (!sameValue(before.get(key), item)) merged.set(key, item);
  return [...merged.values()];
};

export const preserveConcurrentProductivity = (
  base: ProductivityData,
  current: ProductivityData,
  remote: ProductivityData,
): ProductivityData => {
  const merged = {
    ...remote,
    goals: mergeChangedEntities(base.goals, current.goals, remote.goals, (item) => item.id),
    habits: mergeChangedEntities(base.habits, current.habits, remote.habits, (item) => item.id),
    weeklyHistory: mergeChangedEntities(
      base.weeklyHistory,
      current.weeklyHistory,
      remote.weeklyHistory,
      (item) => item.date,
    ),
  };
  for (const key of ['lastResetDate', 'streakCount', 'lastCompletedDate', 'totalXp'] as const) {
    if (!sameValue(base[key], current[key])) Object.assign(merged, { [key]: current[key] });
  }
  const preferenceValues = (value: ProductivityData['preferences']) =>
    value && {
      schemaVersion: value.schemaVersion,
      theme: value.theme,
      fontSize: value.fontSize,
      language: value.language,
      notificationsEnabled: value.notificationsEnabled,
    };
  if (!sameValue(preferenceValues(base.preferences), preferenceValues(current.preferences)))
    merged.preferences = current.preferences;
  return merged;
};
