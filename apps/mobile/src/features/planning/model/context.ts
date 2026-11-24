import type { PlanningPreferences } from '@sui/contracts';
import { eventIntervals, type PlanningCheckIn, type ScheduledBlock } from './planner';
import type { GoogleEvent } from '@/shared/types/models';
import { localDateKey } from '@/shared/domain/productivity/pure';
export interface PlanningContextSnapshot {
  observedAt: string;
  freeSlots: { source: 'estimated'; startAt: string; endAt: string }[];
  preferences: {
    source: 'declared';
    durationMinutes: number;
    preferredPeriod: PlanningPreferences['preferredPeriod'];
  };
  checkIn: (PlanningCheckIn & { source: 'declared' }) | null;
  nextBlock: {
    source: 'observed';
    title: string;
    startAt: string | null;
    durationMinutes: number;
  } | null;
  availableMinutes: { source: 'estimated'; value: number } | null;
}
export function makePlanningContext(
  preferences: PlanningPreferences,
  blocks: ScheduledBlock[],
  checkIn: PlanningCheckIn | null,
  now: Date,
  stale: boolean,
  events: GoogleEvent[] = [],
): PlanningContextSnapshot {
  const current = checkIn?.date === localDateKey(now) ? checkIn : null;
  const next = stale
    ? null
    : blocks.find(
        (block) =>
          block.status === 'scheduled' &&
          block.startAt &&
          Date.parse(block.startAt) >= now.getTime(),
      );
  const dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
  const busy = [
    ...eventIntervals(events),
    ...blocks.flatMap((block) =>
      block.startAt && block.endAt
        ? [{ start: Date.parse(block.startAt), end: Date.parse(block.endAt) }]
        : [],
    ),
  ].sort((a, b) => a.start - b.start);
  const free =
    stale || preferences.restDays.includes(dayNames[now.getDay()]!)
      ? []
      : preferences.windows
          .filter((window) => window.day === dayNames[now.getDay()])
          .flatMap((window) => {
            const beginning = new Date(
              now.getFullYear(),
              now.getMonth(),
              now.getDate(),
              Math.floor(window.startMinute / 60),
              window.startMinute % 60,
            ).getTime();
            const ending = new Date(
              now.getFullYear(),
              now.getMonth(),
              now.getDate(),
              Math.floor(window.endMinute / 60),
              window.endMinute % 60,
            ).getTime();
            let cursor = Math.max(beginning, now.getTime());
            const slots: { start: number; end: number }[] = [];
            for (const interval of busy) {
              if (interval.end <= cursor || interval.start >= ending) continue;
              if (interval.start > cursor)
                slots.push({ start: cursor, end: Math.min(interval.start, ending) });
              cursor = Math.max(cursor, interval.end);
            }
            if (cursor < ending) slots.push({ start: cursor, end: ending });
            return slots;
          });
  const freeMinutes = free.reduce(
    (sum, slot) => sum + Math.floor((slot.end - slot.start) / 60000),
    0,
  );
  return {
    freeSlots: free.slice(0, 3).map((slot) => ({
      source: 'estimated',
      startAt: new Date(slot.start).toISOString(),
      endAt: new Date(slot.end).toISOString(),
    })),
    observedAt: now.toISOString(),
    preferences: {
      source: 'declared',
      durationMinutes: preferences.durationMinutes,
      preferredPeriod: preferences.preferredPeriod,
    },
    checkIn: current ? { ...current, source: 'declared' } : null,
    nextBlock: next
      ? {
          source: 'observed',
          title: next.step.title.slice(0, 80),
          startAt: next.startAt,
          durationMinutes: next.durationMinutes,
        }
      : null,
    availableMinutes:
      !stale && current?.availableMinutes !== null && current?.availableMinutes !== undefined
        ? {
            source: 'estimated',
            value: Math.min(
              freeMinutes,
              Math.max(
                0,
                current.availableMinutes -
                  blocks
                    .filter(
                      (block) =>
                        block.status === 'completed' &&
                        block.startAt &&
                        localDateKey(new Date(block.startAt)) === current.date,
                    )
                    .reduce((sum, block) => sum + block.durationMinutes, 0),
              ),
            ),
          }
        : stale
          ? null
          : { source: 'estimated', value: freeMinutes },
  };
}
