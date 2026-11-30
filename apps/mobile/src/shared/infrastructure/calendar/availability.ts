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
