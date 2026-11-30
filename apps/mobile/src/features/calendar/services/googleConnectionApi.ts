import type { CalendarWrite } from '@sui/contracts';
import type { CalendarQuery } from '@/shared/infrastructure/calendar/planningCalendar';
import { auth, getAppCheckToken } from '@/shared/infrastructure/firebase/firebase';
import type { GoogleEvent } from '@/shared/types/models';
import { isGoogleEvent } from './googleSync';
import { readEnv } from '@/shared/config/env';

const API_BASE = readEnv('EXPO_PUBLIC_CONNECTIONS_API_URL').replace(/\/$/, '');

type ConnectionStatusResponse = { connected: boolean };
type CalendarEventsResponse = { events: GoogleEvent[]; syncedAt: number };
type MirrorUpsertResponse = {
  googleEventId: string;
  calendarId: string;
  status: string;
  unchanged?: boolean;
  deleted?: boolean;
};

export class ConnectionApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ConnectionApiError';
  }
}

export const googleCalendarApiConfigured = (): boolean => Boolean(API_BASE);

const request = async <T>(endpoint: string, init: RequestInit = {}): Promise<T> => {
  const user = auth.currentUser;
  if (!user) throw new ConnectionApiError(401, 'Sesión no disponible.');
  if (!API_BASE) throw new ConnectionApiError(503, 'Conexiones no configuradas.');

  const [idToken, appCheckToken] = await Promise.all([user.getIdToken(), getAppCheckToken()]);
  const response = await fetch(`${API_BASE}/${endpoint}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
      ...init.headers,
    },
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new ConnectionApiError(
      response.status,
      body.error || 'No se pudo completar la conexión.',
    );
  }
  return body;
};

export const getGoogleCalendarConnectionStatus = async (): Promise<boolean> =>
  (await request<ConnectionStatusResponse>('googleCalendarStatus', { method: 'GET' })).connected;

export const connectGoogleCalendar = async (params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
}): Promise<void> => {
  await request('googleCalendarConnect', {
    method: 'POST',
    body: JSON.stringify(params),
  });
};

export const syncGoogleCalendarConnection = async (): Promise<CalendarEventsResponse> => {
  const result = await request<CalendarEventsResponse>('googleCalendarSync', {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (
    !Array.isArray(result.events) ||
    !result.events.every(isGoogleEvent) ||
    !Number.isFinite(result.syncedAt) ||
    result.syncedAt <= 0 ||
    result.syncedAt > Date.now() + 60000
  )
    throw new ConnectionApiError(502, 'Datos de calendario inválidos.');
  return result;
};

export const disconnectGoogleCalendarConnection = async (): Promise<void> => {
  await request('googleCalendarDisconnect', {
    method: 'POST',
    body: JSON.stringify({}),
  });
};

export const mirrorUpsert = async (params: {
  suiId: string;
  suiType: 'goal' | 'habit';
  startDate?: string;
  timeZone?: string;
}): Promise<MirrorUpsertResponse> =>
  request<MirrorUpsertResponse>('googleMirrorUpsert', {
    method: 'POST',
    body: JSON.stringify(params),
  });

export const mirrorDelete = async (suiId: string): Promise<void> => {
  await request('googleMirrorDelete', {
    method: 'POST',
    body: JSON.stringify({ suiId }),
  });
};

export async function readChatCalendar(
  query: CalendarQuery,
  signal: AbortSignal,
): Promise<(GoogleEvent & { etag?: string })[]> {
  const { events } = await request<{ events: (GoogleEvent & { etag?: string })[] }>(
    'googleCalendarChatRead',
    {
      method: 'POST',
      body: JSON.stringify(query),
      signal,
    },
  );
  if (!Array.isArray(events) || !events.every(isGoogleEvent))
    throw new ConnectionApiError(502, 'Datos de calendario inválidos.');
  return events;
}

export async function writeChatCalendar(
  action: CalendarWrite,
): Promise<'saved' | 'changed' | 'failed'> {
  try {
    const { eventId } = await request<{ eventId: string }>('googleCalendarChatWrite', {
      method: 'POST',
      body: JSON.stringify(action),
    });
    return eventId ? 'saved' : 'failed';
  } catch (error) {
    return error instanceof ConnectionApiError && error.status === 409 ? 'changed' : 'failed';
  }
}
