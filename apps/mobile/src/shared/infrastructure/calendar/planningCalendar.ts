import type { CalendarRange, CalendarWrite } from '@sui/contracts';
import { createContext, useContext } from 'react';
import type { GoogleEvent } from '@/shared/types/models';
export type CalendarQuery = CalendarRange & { includeTitles: boolean; includeRef: boolean };
export type CalendarRead =
  | { kind: 'read'; events: (GoogleEvent & { etag?: string })[] }
  | { kind: 'reauth' | 'unavailable' };

export interface PlanningCalendarState {
  data: GoogleEvent[];
  lastSyncedAt: number | null;
  status:
    | 'disconnected'
    | 'connected'
    | 'connecting'
    | 'syncing'
    | 'offline'
    | 'error'
    | 'reauthRequired';
  sync: () => Promise<boolean>;
  readForChat?: (query: CalendarQuery, signal: AbortSignal) => Promise<CalendarRead>;
  writeForChat?: (action: CalendarWrite) => Promise<'saved' | 'changed' | 'failed'>;
  connectForChat?: () => Promise<boolean>;
  connect?: () => Promise<boolean>;
  connected?: boolean;
  configured?: boolean;
}
export const PlanningCalendarContext = createContext<PlanningCalendarState>({
  data: [],
  lastSyncedAt: null,
  status: 'disconnected',
  sync: async () => false,
});
export const usePlanningCalendar = (): PlanningCalendarState => useContext(PlanningCalendarContext);
export const isPlanningCalendarStale = (state: PlanningCalendarState, now = Date.now()): boolean =>
  state.status !== 'disconnected' &&
  (!state.lastSyncedAt ||
    now - state.lastSyncedAt > 600000 ||
    state.status === 'offline' ||
    state.status === 'connecting' ||
    state.status === 'reauthRequired' ||
    state.status === 'error');
