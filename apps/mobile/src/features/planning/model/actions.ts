import type { GoogleEvent } from '@/shared/types/models';
import type { PlanningPreferences } from '@sui/contracts';
import { localDateKey } from '@/shared/domain/productivity/pure';
import { eventIntervals, type ScheduledBlock } from './planner';
const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export function canPlaceBlock(
  block: ScheduledBlock,
  start: Date,
  blocks: ScheduledBlock[],
  events: GoogleEvent[],
  preferences: PlanningPreferences,
  now: Date,
): boolean {
  const date = localDateKey(start);
  const end = start.getTime() + block.durationMinutes * 60000;
  if (
    !Number.isFinite(start.getTime()) ||
    start < now ||
    date > localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)) ||
    preferences.restDays.includes(days[start.getDay()]!)
  )
    return false;
  if (block.step.target.kind === 'habit' && date !== block.occurrenceDate) return false;
  if (
    !preferences.windows.some((window) => {
      if (window.day !== days[start.getDay()]) return false;
      const beginning = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate(),
        Math.floor(window.startMinute / 60),
        window.startMinute % 60,
      ).getTime();
      const ending = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate(),
        Math.floor(window.endMinute / 60),
        window.endMinute % 60,
      ).getTime();
      return start.getTime() >= beginning && end <= ending;
    })
  )
    return false;
  const others = blocks.filter((item) => item.id !== block.id && item.startAt && item.endAt);
  if (
    others.filter((item) => localDateKey(new Date(item.startAt!)) === date).length >=
    preferences.maxBlocksPerDay
  )
    return false;
  const intervals = [
    ...eventIntervals(events),
    ...others.map((item) => ({ start: Date.parse(item.startAt!), end: Date.parse(item.endAt!) })),
  ];
  const gap = preferences.breakMinutes * 60000;
  return !intervals.some(
    (interval) => start.getTime() < interval.end + gap && end + gap > interval.start,
  );
}
