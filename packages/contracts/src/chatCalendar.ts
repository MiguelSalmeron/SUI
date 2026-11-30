export type CalendarRange = { start: string; end: string; timeZone: string };
export type CalendarEventRef = { id: string; etag: string };
export type CalendarWindow = { start: string; end: string; title?: string; ref?: number };
export type ChatCalendarContext = CalendarRange & {
  purpose: 'availability' | 'events' | 'create' | 'move';
  windows: CalendarWindow[];
  partial: boolean;
};
export const CALENDAR_PLAN_START = '<sui_calendar_change>';
export const CALENDAR_PLAN_END = '</sui_calendar_change>';
export type ChatCalendarProposal = { title: string; start: string; end: string; ref?: number };
export type CalendarWrite = ChatCalendarProposal & {
  timeZone: string;
  operationId: string;
  target?: CalendarEventRef;
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const instant = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
  Number.isFinite(Date.parse(value));
const interval = (value: unknown): Pick<CalendarRange, 'start' | 'end'> | null => {
  const { start, end } = record(value);
  return instant(start) && instant(end) && Date.parse(start) < Date.parse(end)
    ? { start, end }
    : null;
};
const zone = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat('es', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};
export function parseCalendarRange(value: unknown): CalendarRange | null {
  const range = interval(value);
  const { timeZone } = record(value);
  if (!range || !zone(timeZone) || Date.parse(range.end) - Date.parse(range.start) > 32 * 86400000)
    return null;
  return { ...range, timeZone };
}
export function parseChatCalendarContext(value: unknown): ChatCalendarContext | null {
  const range = parseCalendarRange(value);
  const { purpose, windows, partial } = record(value);
  if (
    !range ||
    (purpose !== 'availability' &&
      purpose !== 'events' &&
      purpose !== 'create' &&
      purpose !== 'move') ||
    !Array.isArray(windows) ||
    windows.length > 40 ||
    typeof partial !== 'boolean'
  )
    return null;
  const clean: CalendarWindow[] = [];
  for (const window of windows) {
    const times = interval(window);
    const { title, ref } = record(window);
    if (
      !times ||
      Date.parse(times.start) < Date.parse(range.start) ||
      Date.parse(times.end) > Date.parse(range.end)
    )
      return null;
    clean.push({
      ...times,
      ...((purpose === 'events' || purpose === 'move') && typeof title === 'string'
        ? { title: title.slice(0, 150) }
        : {}),
      ...(purpose === 'move' &&
      typeof ref === 'number' &&
      Number.isInteger(ref) &&
      ref > 0 &&
      ref <= 40
        ? { ref }
        : {}),
    });
  }
  return { ...range, purpose, windows: clean, partial };
}
export function parseCalendarProposal(value: unknown): ChatCalendarProposal | null {
  const times = interval(value);
  const { title, ref } = record(value);
  if (
    !times ||
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 150 ||
    (ref !== undefined &&
      (typeof ref !== 'number' || !Number.isInteger(ref) || ref < 1 || ref > 40))
  )
    return null;
  return { ...times, title: title.trim(), ...(typeof ref === 'number' ? { ref } : {}) };
}
export function parseCalendarWrite(value: unknown): CalendarWrite | null {
  const proposal = parseCalendarProposal(value);
  const { timeZone, operationId, target } = record(value);
  if (
    !proposal ||
    !zone(timeZone) ||
    typeof operationId !== 'string' ||
    !/^[a-f0-9]{32}$/.test(operationId)
  )
    return null;
  if (target === undefined)
    return proposal.ref === undefined ? { ...proposal, timeZone, operationId } : null;
  const { id, etag } = record(target);
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,1024}$/.test(id) ||
    typeof etag !== 'string' ||
    !/^"[^"\r\n]{1,200}"$/.test(etag)
  )
    return null;
  return { ...proposal, timeZone, operationId, target: { id, etag } };
}
