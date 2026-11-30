import type { CalendarRange, ChatCalendarContext } from '@sui/contracts';
import type { GoogleEvent } from '@/shared/types/models';
import { eventIntervals } from '@/shared/infrastructure/calendar/availability';

export const calendarMention = /(^|\s)@(calendar|calendario)(?=\s|$)/gi;
export const calendarMenu = /(^|\s)@(c(?:a(?:l(?:e(?:n(?:d(?:a(?:r(?:i(?:o)?)?)?)?)?)?)?)?)?)?$/i;

export type CalendarRequest = { range: CalendarRange; purpose: ChatCalendarContext['purpose'] };
type CalendarIntent = CalendarRequest | 'clarify' | 'offer' | null;
const dayNames = [
  'domingo|sunday',
  'lunes|monday',
  'martes|tuesday',
  'miercoles|wednesday',
  'jueves|thursday',
  'viernes|friday',
  'sabado|saturday',
];

export function calendarIntent(
  text: string,
  mentioned: boolean,
  previous?: CalendarRequest,
  now = new Date(),
): CalendarIntent {
  const query = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    /\b(sin (mi |el )?(agenda|calendario)|without (my |the )?calendar|no (uses|mires|consultes) (mi |el )?(agenda|calendario))\b/.test(
      query,
    )
  )
    return null;
  const calendarWords =
    /\b(calendario|calendar|mi agenda|mis eventos|my schedule|my events)\b/.test(query);
  const asksForCalendar =
    /\b(revis\w*|chec\w*|chek\w*|consult\w*|mira|ve|lee|check|review|look|show|huecos|disponibilidad|free time|find|cuando|tengo|que hay|que eventos|organiza|planifica)\b/.test(
      query,
    );
  const explicit =
    (calendarWords && asksForCalendar) ||
    /\b(que (tengo|hay) (hoy|manana|el |esta semana)|what('s| is) on my)\b/.test(query);
  const move = /\b(muev[ea]|move|cambia|reprogram\w*|reschedul\w*)\b/.test(query);
  const create = /\b(crea|crear|agenda|agendame|bloquea|add|create|schedule|book)\b/.test(query);
  const weekdays = dayNames.flatMap((day, index) =>
    new RegExp(`\\b(?:${day})\\b`).test(query) ? [index] : [],
  );
  const weekday = weekdays[0] ?? -1;
  const follow = previous && /^\s*[¿?]?(y|and|que tal|what about)\b/.test(query) && weekday >= 0;
  const eventWord = /\b(eventos?|events?|bloques?|blocks?|reunion|meeting|cita|appointment)\b/.test(
    query,
  );
  const eventChange = (move || create) && (eventWord || calendarWords);
  if (!mentioned && !explicit && !follow && !eventChange) {
    return /\b(organiza|planifica|planea|plan|organize)\b.*\b(dia|semana|day|week)\b/.test(query)
      ? 'offer'
      : null;
  }
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  let days = 1;
  const dates = [...query.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)];
  const iso = dates[0];
  if (iso) {
    start.setFullYear(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (start.getMonth() !== Number(iso[2]) - 1 || start.getDate() !== Number(iso[3]))
      return 'clarify';
  } else if (
    /\b(esta semana|this week|proxima semana|semana (que viene|pr[oó]xima)|next week)\b/.test(query)
  ) {
    start.setDate(
      start.getDate() -
        ((start.getDay() + 6) % 7) +
        (/proxima|que viene|next week/.test(query) ? 7 : 0),
    );
    days = 7;
  } else if (/\b(manana|tomorrow)\b/.test(query)) {
    start.setDate(start.getDate() + 1);
  } else if (weekday >= 0) {
    if (follow && previous) start.setTime(Date.parse(previous.range.start));
    const offset = follow
      ? ((weekday + 6) % 7) - ((start.getDay() + 6) % 7)
      : (weekday - start.getDay() + 7) % 7;
    start.setDate(start.getDate() + offset);
  } else if (
    !/\b(hoy|today)\b/.test(query) &&
    /\b(seman\w*|mes|month|week\w*|ayer|yesterday|\d{1,2}\/\d{1,2})\b/.test(query)
  ) {
    return 'clarify';
  }
  const end = new Date(start);
  end.setDate(end.getDate() + days);
  if (move) {
    const around = new Date(now);
    around.setHours(0, 0, 0, 0);
    const include = (candidate: Date) => {
      if (candidate < start) start.setTime(candidate.getTime());
      candidate.setDate(candidate.getDate() + 1);
      if (candidate > end) end.setTime(candidate.getTime());
    };
    for (const day of weekdays) {
      const candidate = new Date(around);
      candidate.setDate(candidate.getDate() + ((day - around.getDay() + 7) % 7));
      include(candidate);
    }
    for (const [, year, month, day] of dates) {
      const candidate = new Date(around);
      candidate.setFullYear(Number(year), Number(month) - 1, Number(day));
      if (candidate.getMonth() !== Number(month) - 1 || candidate.getDate() !== Number(day))
        return 'clarify';
      include(candidate);
    }
    if (end.getTime() - start.getTime() > 32 * 86400000) return 'clarify';
  }
  const wantsAvailability =
    /\b(huecos|libres?|disponibilidad|availability|free|cuando puedo|when can)\b/.test(query);
  const purpose = move
    ? 'move'
    : create && (mentioned || eventWord)
      ? 'create'
      : wantsAvailability
        ? 'availability'
        : /\b(eventos|events|revis\w*|chec\w*|chek\w*|consult\w*|tengo|agenda|check|review)\b/.test(
              query,
            )
          ? 'events'
          : follow && previous
            ? previous.purpose === 'move' || previous.purpose === 'events'
              ? 'events'
              : 'availability'
            : 'availability';
  return {
    range: {
      start: start.toISOString(),
      end: end.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    },
    purpose,
  };
}
export const hasCalendarDate = (text: string): boolean =>
  /\b(hoy|today|ma[nñ]ana|tomorrow|semana|week|mes|month|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d\d-\d\d)\b/i.test(
    text,
  );

export const isCalendarDateReply = (text: string): boolean =>
  /^\s*(?:hoy|today|mañana|manana|tomorrow|(?:esta|pr[oó]xima) semana|this week|next week|(?:el |on )?(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{4}-\d\d-\d\d)[.!?\s]*$/i.test(
    text,
  );

export type ChatReadEvent = GoogleEvent & { etag?: string };
export function calendarContext(
  intent: CalendarRequest,
  events: ChatReadEvent[],
  now = new Date(),
): ChatCalendarContext {
  const { range, purpose } = intent;
  const from = Date.parse(range.start);
  const end = Date.parse(range.end);
  const windows: ChatCalendarContext['windows'] = [];
  const add = (start: number, until: number, extra = {}) => {
    if (until > start)
      windows.push({
        start: new Date(start).toISOString(),
        end: new Date(until).toISOString(),
        ...extra,
      });
  };
  if (purpose === 'events' || purpose === 'move') {
    events.forEach((event, index) => {
      const time = eventIntervals([{ ...event, transparency: 'opaque' }])[0];
      if (time)
        add(Math.max(from, time.start), Math.min(end, time.end), {
          title: event.title,
          ...(purpose === 'move' && event.etag && index < 40 ? { ref: index + 1 } : {}),
        });
    });
  } else {
    const busy = eventIntervals(events).sort((a, b) => a.start - b.start);
    let cursor = Math.max(from, Math.min(Math.ceil(now.getTime() / 60000) * 60000, end));
    for (const event of busy) {
      if (event.end <= cursor || event.start >= end) continue;
      add(cursor, Math.max(cursor, event.start));
      cursor = Math.max(cursor, event.end);
    }
    add(cursor, end);
  }
  return { ...range, purpose, windows: windows.slice(0, 40), partial: windows.length > 40 };
}
