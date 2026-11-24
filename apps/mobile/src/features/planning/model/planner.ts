import type { PlanningPreferences } from '@sui/contracts';
import {
  rankDayCandidates,
  type AvailableTime,
  type Energy,
  type PlanStep,
  isHabitDueToday,
  localDateKey,
} from '@/shared/domain/productivity/pure';
import type { Goal, GoogleEvent, Habit } from '@/shared/types/models';
import type { FocusTarget } from '@/shared/focus/focusTypes';

export interface ScheduledBlock {
  id: string;
  step: PlanStep;
  occurrenceDate: string;
  startAt: string | null;
  endAt: string | null;
  durationMinutes: number;
  status: 'scheduled' | 'unscheduled' | 'started' | 'paused' | 'completed';
  fixed: boolean;
  fixedUntil?: string;
  reason: 'initial' | 'conflict' | 'expired' | 'preference' | 'no_space';
}
export interface PlanningCheckIn {
  date: string;
  energy: 'low' | 'normal' | 'high';
  availableMinutes: number | null;
  recordedAt: string;
}
type Interval = { start: number; end: number };
const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export const targetKey = (target: FocusTarget): string =>
  target.kind === 'habit'
    ? `habit:${target.habitId}`
    : target.kind === 'milestone'
      ? `milestone:${target.goalId}:${target.milestoneId}`
      : `goal:${target.goalId}`;
const localMinute = (date: Date, minute: number): number => {
  const value = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    Math.floor(minute / 60),
    minute % 60,
  );
  return value.getTime();
};
const overlap = (start: number, end: number, intervals: Interval[], gap = 0): boolean =>
  intervals.some((item) => start < item.end + gap && end + gap > item.start);
export function eventIntervals(events: GoogleEvent[]): Interval[] {
  return events
    .filter((event) => event.transparency !== 'transparent')
    .flatMap((event) => {
      const start = new Date(event.startAt).getTime();
      const endDate = new Date(`${event.endAt.slice(0, 10)}T00:00:00`);
      endDate.setDate(endDate.getDate() + 1);
      const end = event.allDay ? endDate.getTime() : new Date(event.endAt).getTime();
      return Number.isFinite(start) && Number.isFinite(end) && end > start ? [{ start, end }] : [];
    });
}
export function buildAdaptivePlan(input: {
  goals: Goal[];
  habits: Habit[];
  events: GoogleEvent[];
  preferences: PlanningPreferences;
  previous: ScheduledBlock[];
  now: Date;
  checkIn: PlanningCheckIn | null;
  activeTarget: FocusTarget | null;
}): ScheduledBlock[] {
  const { goals, habits, events, preferences: prefs, previous, now, activeTarget } = input;
  if (!prefs.windows.length || !Number.isFinite(now.getTime())) return [];
  const today = localDateKey(now);
  const checkIn = input.checkIn?.date === today ? input.checkIn : null;
  const busy = eventIntervals(events);
  const assigned: ScheduledBlock[] = [];
  const usedGoals = new Set<string>();
  const previousMap = new Map(previous.map((block) => [block.id, block]));
  const validTarget = (block: ScheduledBlock) => {
    const target = block.step.target;
    if (target.kind === 'habit') {
      const habit = habits.find((item) => item.id === target.habitId);
      if (!habit) return false;
      const date = new Date(`${block.occurrenceDate}T12:00:00`);
      return (
        isHabitDueToday(
          { ...habit, completed: habit.lastCompletedDate === block.occurrenceDate },
          date,
        ) &&
        (block.occurrenceDate > today || !habit.completed)
      );
    }
    const goal = goals.find((item) => item.id === target.goalId);
    return Boolean(
      goal &&
      !goal.completed &&
      (target.kind !== 'milestone' ||
        goal.milestones.some((item) => item.id === target.milestoneId && !item.completed)),
    );
  };
  for (const block of previous) {
    const blockDate = block.startAt ? localDateKey(new Date(block.startAt)) : block.occurrenceDate;
    if (blockDate < today || (!validTarget(block) && block.status !== 'completed')) continue;
    if (
      (block.fixed && (!block.fixedUntil || block.fixedUntil >= today)) ||
      block.status === 'started' ||
      block.status === 'paused' ||
      block.status === 'completed' ||
      (activeTarget && targetKey(activeTarget) === targetKey(block.step.target))
    ) {
      assigned.push(block);
      if (block.step.target.kind !== 'habit') usedGoals.add(targetKey(block.step.target));
    }
  }
  for (const block of previous) {
    if (
      assigned.some((item) => item.id === block.id) ||
      !validTarget(block) ||
      !block.startAt ||
      !block.endAt ||
      Date.parse(block.startAt) < now.getTime()
    )
      continue;
    const date = new Date(block.startAt);
    const dateKey = localDateKey(date);
    const dayName = DAY_NAMES[date.getDay()]!;
    if (
      dateKey > localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)) ||
      prefs.restDays.includes(dayName)
    )
      continue;
    if (
      !prefs.windows.some(
        (window) =>
          window.day === dayName &&
          Date.parse(block.startAt!) >= localMinute(date, window.startMinute) &&
          Date.parse(block.endAt!) <= localMinute(date, window.endMinute),
      )
    )
      continue;
    const dayBlocks = assigned.filter(
      (item) => item.startAt && localDateKey(new Date(item.startAt)) === dateKey,
    );
    if (
      dayBlocks.length >= prefs.maxBlocksPerDay ||
      (dateKey === today &&
        checkIn?.availableMinutes !== null &&
        checkIn?.availableMinutes !== undefined &&
        dayBlocks.reduce((sum, item) => sum + item.durationMinutes, 0) + block.durationMinutes >
          checkIn.availableMinutes)
    )
      continue;
    const intervals = [
      ...busy,
      ...assigned.flatMap((item) =>
        item.startAt && item.endAt
          ? [{ start: Date.parse(item.startAt), end: Date.parse(item.endAt) }]
          : [],
      ),
    ];
    if (
      overlap(
        Date.parse(block.startAt),
        Date.parse(block.endAt),
        intervals,
        prefs.breakMinutes * 60000,
      )
    )
      continue;
    if (block.step.target.kind !== 'habit') {
      const target = block.step.target;
      const deadline = goals.find((goal) => goal.id === target.goalId)?.deadline;
      if (deadline && deadline >= today && dateKey > deadline) continue;
      usedGoals.add(targetKey(target));
    }
    assigned.push({
      ...block,
      fixed: block.fixed && (!block.fixedUntil || block.fixedUntil >= today),
    });
  }
  const blocked = (): Interval[] => [
    ...busy,
    ...assigned.flatMap((block) =>
      block.startAt && block.endAt
        ? [{ start: Date.parse(block.startAt), end: Date.parse(block.endAt) }]
        : [],
    ),
  ];
  const goalFitsDeadline = (step: PlanStep, date: string): boolean => {
    if (step.target.kind === 'habit') return true;
    const target = step.target;
    const deadline = goals.find((goal) => goal.id === target.goalId)?.deadline;
    return !deadline || deadline < today ? date === today : date <= deadline;
  };
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    const date = localDateKey(day);
    const dayName = DAY_NAMES[day.getDay()]!;
    if (prefs.restDays.includes(dayName)) continue;
    const candidates = rankDayCandidates({
      goals,
      habits: habits.map((habit) => ({
        ...habit,
        completed: date === today ? habit.completed : habit.lastCompletedDate === date,
      })),
      now: day,
      energy: offset === 0 ? (checkIn?.energy ?? 'normal') : 'normal',
      availableTime: null,
    });
    let windows = prefs.windows
      .filter((window) => window.day === dayName)
      .map((window) => ({
        start: localMinute(day, window.startMinute),
        end: localMinute(day, window.endMinute),
      }));
    const preferred = prefs.preferredPeriod;
    const periodHour = preferred === 'morning' ? 7 : preferred === 'afternoon' ? 12 : 17;
    if (preferred)
      windows = windows
        .flatMap((window) => {
          const edge = localMinute(day, periodHour * 60);
          return edge > window.start && edge < window.end
            ? [
                { start: edge, end: window.end },
                { start: window.start, end: edge },
              ]
            : [window];
        })
        .sort(
          (a, b) =>
            Math.abs(new Date(a.start).getHours() - periodHour) -
            Math.abs(new Date(b.start).getHours() - periodHour),
        );
    for (const step of candidates) {
      const key = targetKey(step.target);
      const id = step.target.kind === 'habit' ? `${key}:${date}` : key;
      if (
        assigned.some((block) => block.id === id) ||
        (step.target.kind !== 'habit' && usedGoals.has(key))
      )
        continue;
      if (!goalFitsDeadline(step, date)) continue;
      const old = previousMap.get(id);
      const duration = old?.durationMinutes ?? prefs.durationMinutes;
      const count = assigned.filter(
        (block) => block.startAt && localDateKey(new Date(block.startAt)) === date,
      ).length;
      const usedMinutes = assigned
        .filter((block) => block.startAt && localDateKey(new Date(block.startAt)) === date)
        .reduce((sum, block) => sum + block.durationMinutes, 0);
      if (
        count >= prefs.maxBlocksPerDay ||
        (offset === 0 &&
          checkIn?.availableMinutes !== null &&
          checkIn?.availableMinutes !== undefined &&
          usedMinutes + duration > checkIn.availableMinutes)
      )
        continue;
      const intervals = blocked();
      const gap = prefs.breakMinutes * 60000;
      let start: number | null = null;
      if (old?.startAt && old.endAt) {
        const oldStart = Date.parse(old.startAt);
        const oldEnd = Date.parse(old.endAt);
        if (
          oldStart >= now.getTime() &&
          localDateKey(new Date(oldStart)) === date &&
          windows.some((window) => oldStart >= window.start && oldEnd <= window.end) &&
          !overlap(oldStart, oldEnd, intervals, gap)
        )
          start = oldStart;
      }
      if (start === null)
        for (const window of windows) {
          for (
            let minute = Math.ceil(Math.max(window.start, now.getTime()) / 60000) * 60000;
            minute + duration * 60000 <= window.end;
            minute += 60000
          ) {
            if (!overlap(minute, minute + duration * 60000, intervals, gap)) {
              start = minute;
              break;
            }
          }
          if (start !== null) break;
        }
      if (start === null) continue;
      const block: ScheduledBlock = {
        id,
        step: { ...step, blockMinutes: duration },
        occurrenceDate: step.target.kind === 'habit' ? date : (old?.occurrenceDate ?? today),
        startAt: new Date(start).toISOString(),
        endAt: new Date(start + duration * 60000).toISOString(),
        durationMinutes: duration,
        status: 'scheduled',
        fixed: false,
        reason: !old
          ? 'initial'
          : old.startAt === new Date(start).toISOString()
            ? old.reason
            : old.startAt && Date.parse(old.startAt) < now.getTime()
              ? 'expired'
              : 'conflict',
      };
      assigned.push(block);
      if (step.target.kind !== 'habit') usedGoals.add(key);
    }
  }
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12);
    const date = localDateKey(day);
    const candidates = rankDayCandidates({
      goals,
      habits: habits.map((habit) => ({
        ...habit,
        completed: date === today ? habit.completed : habit.lastCompletedDate === date,
      })),
      now: day,
      energy: 'normal',
      availableTime: null,
    });
    for (const step of candidates) {
      const key = targetKey(step.target);
      const id = step.target.kind === 'habit' ? `${key}:${date}` : key;
      if (
        assigned.some((block) => block.id === id) ||
        (step.target.kind !== 'habit' && usedGoals.has(key))
      )
        continue;
      if (step.target.kind !== 'habit' && offset > 0) continue;
      const old = previousMap.get(id);
      assigned.push({
        id,
        step,
        occurrenceDate: date,
        startAt: null,
        endAt: null,
        durationMinutes: old?.durationMinutes ?? prefs.durationMinutes,
        status: 'unscheduled',
        fixed: false,
        reason: 'no_space',
      });
      if (step.target.kind !== 'habit') usedGoals.add(key);
    }
  }
  return assigned.sort(
    (a, b) =>
      (a.startAt ?? `${a.occurrenceDate}T23:59:59`).localeCompare(
        b.startAt ?? `${b.occurrenceDate}T23:59:59`,
      ) || a.id.localeCompare(b.id),
  );
}
export function blocksForDate(blocks: ScheduledBlock[], date: string): ScheduledBlock[] {
  return blocks.filter((block) =>
    block.startAt ? localDateKey(new Date(block.startAt)) === date : block.occurrenceDate === date,
  );
}

/**
 * Traduce el check-in del día a las restricciones que el plan de Inicio
 * entiende (PRD §Agenda adaptable): energía (minutos declarados) y espacio
 * (disponibilidad en los cubos 30/60/120 que `AvailableTime` admite).
 *
 * Caducidad diaria: si el check-in no es de `today`, no hay restricción y el
 * plan vuelve a sus valores default ('normal' / null). Declarar cero minutos
 * significa "sin espacio hoy": el caller decide mostrar un plan vacío (los
 * cubos de `AvailableTime` no tienen valor para cero, así que acá se entrega
 * el menor y el caller respeta `declaredMinutes === 0`).
 */
export type TodayCheckInWindow = {
  energy: Energy;
  availableTime: AvailableTime;
  declaredMinutes: number | null;
};

export function checkInForToday(
  checkIn: PlanningCheckIn | null,
  today: string,
): TodayCheckInWindow | null {
  if (!checkIn || checkIn.date !== today) return null;
  if (!['low', 'normal', 'high'].includes(checkIn.energy)) return null;
  const minutes = checkIn.availableMinutes;
  const bucket: AvailableTime =
    minutes === null ? null : minutes <= 30 ? 30 : minutes <= 60 ? 60 : 120;
  return { energy: checkIn.energy, availableTime: bucket, declaredMinutes: minutes };
}

/**
 * Recorta los bloques de hoy al espacio declarado en el check-in (sin borrar
 * fechas ni modificar estados: sólo se filtra lo que Inicio muestra). Los
 * bloques ya vienen ordenados por hora; se acumulan y se detiene al cruzar el
 * tope. `null` (sin declaración) o caducidad devuelven la lista completa.
 */
export function restrictBlocksToAvailableMinutes(
  blocks: ScheduledBlock[],
  minutes: number | null,
): ScheduledBlock[] {
  if (minutes === null) return blocks;
  const kept: ScheduledBlock[] = [];
  let used = 0;
  for (const block of blocks) {
    if (!block.startAt) continue; // Bloques sin espacio no comprometen agenda declarada.
    if (used + block.durationMinutes > minutes) break;
    used += block.durationMinutes;
    kept.push(block);
  }
  return kept;
}
