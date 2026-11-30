import type { GoogleEvent } from '@/shared/types/models';

type Interval = { start: number; end: number };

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
export function availableToday(events: GoogleEvent[], now = new Date()): string[] {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const end = midnight.getTime();
  const minute = 60000;
  let cursor = Math.ceil(now.getTime() / minute) * minute;
  const ranges: string[] = [];
  const clock = (ms: number) => {
    if (ms === end) return '24:00';
    const date = new Date(ms);
    return [date.getHours(), date.getMinutes()]
      .map((part) => String(part).padStart(2, '0'))
      .join(':');
  };
  const add = (until: number) => {
    if (until - cursor >= 5 * minute && ranges.length < 8) {
      ranges.push(`${clock(cursor)}–${clock(until)}`);
    }
  };
  for (const interval of eventIntervals(events).sort((a, b) => a.start - b.start)) {
    if (interval.end <= cursor || interval.start >= end) continue;
    add(Math.floor(interval.start / minute) * minute);
    cursor = Math.min(end, Math.ceil(interval.end / minute) * minute);
  }
  add(end);
  return ranges;
}
