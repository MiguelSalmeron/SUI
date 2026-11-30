import {
  CHAT_PLAN_CAPABILITY,
  parseChatPlan,
  type ChatPlanProposal,
  parseCalendarProposal,
  type ChatCalendarContext,
  type ChatCalendarProposal,
} from '@sui/contracts';
import { localDateKey } from '@/shared/domain/productivity/pure';
/**
 * Cliente de streaming (SSE) hacia la Cloud Function `chatProxy`.
 *
 * Hermes rompe el streaming nativo de `fetch()` en React Native, por eso se
 * usa `react-native-sse` (XHR-based) — mitigación del riesgo de streaming.
 *
 * La función proxy emite eventos SSE normalizados:
 *   data: {"content":"<delta>"}   (uno por chunk)
 *   data: [DONE]                  (fin del stream)
 */

import EventSource from 'react-native-sse';
import { auth, getAppCheckToken } from '@/shared/infrastructure/firebase/firebase';
import { signInAnon } from '@/features/auth/public';
import { readEnv } from '@/shared/config/env';
import { PromptMessage } from '../types/chat';

const PROXY_URL = readEnv('EXPO_PUBLIC_CHAT_PROXY_URL');

/**
 * El token de App Check puede quedarse esperando a reCAPTCHA (red lenta, clave
 * mal configurada, bloqueador). El proxy lo verifica en modo `monitor`, así que
 * un token ausente no bloquea la respuesta: se espera un máximo corto y se sigue
 * sin él. Antes, `await` sin techo colgaba el stream hasta morir por timeout.
 */
const APP_CHECK_TIMEOUT_MS = 4000;

const withTimeout = <T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

export interface StreamHandlers {
  onCalendarProposal?: (proposal: ChatCalendarProposal) => void;
  onProposal?: (proposal: ChatPlanProposal) => void;
  onReasoning?: (delta: string, part: number) => void;
  onIncomplete?: () => void;
  onChunk: (delta: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
}

export interface StreamController {
  cancel: () => void;
}

/**
 * Inicia un stream de respuesta. Devuelve un controlador para cancelarlo
 * (p. ej. si el usuario abandona la pantalla).
 */
export const streamChat = async (
  payload: PromptMessage[],
  handlers: StreamHandlers,
  proposals = false,
  signal?: AbortSignal,
  calendar?: ChatCalendarContext,
): Promise<StreamController> => {
  if (!PROXY_URL) {
    handlers.onError('Falta configurar EXPO_PUBLIC_CHAT_PROXY_URL (URL del proxy de chat).');
    return { cancel: () => undefined };
  }

  // Token de Firebase Auth: el proxy lo verifica antes de gastar tokens.
  let idToken: string;
  let appCheckToken = '';
  try {
    // Entrar directo a `/app` (atajo, PWA, recarga) puede dejar la app sin
    // sesión: el alta anónima sólo corre al completar el onboarding. Sin esto
    // el chat contestaba «Se cortó la conexión» sin intentar conectarse.
    if (!auth.currentUser) await signInAnon();
    const user = auth.currentUser;
    if (!user) throw new Error('no-auth');
    if (signal?.aborted) return { cancel: () => undefined };
    idToken = await user.getIdToken();
    // Sin techo: el token es opcional para el proxy en modo monitor.
    appCheckToken = await withTimeout(getAppCheckToken(), APP_CHECK_TIMEOUT_MS, '');
    if (auth.currentUser !== user) throw new Error('owner-changed');
  } catch {
    handlers.onError('Sesión no válida. Reinicia la app e inténtalo de nuevo.');
    return { cancel: () => undefined };
  }

  if (signal?.aborted) return { cancel: () => undefined };
  const timeout = proposals || handlers.onReasoning ? 95000 : 30000;
  const es = new EventSource<'proposal' | 'reasoning_summary' | 'calendar_proposal'>(PROXY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
    },
    body: JSON.stringify({
      messages: payload,
      ...(calendar ? { calendar } : {}),
      ...(proposals || handlers.onReasoning
        ? {
            capabilities: [
              ...(proposals ? [CHAT_PLAN_CAPABILITY] : []),
              ...(handlers.onReasoning ? ['chat_reasoning_summary_v1'] : []),
            ],
            ...(proposals ? { localDate: localDateKey() } : {}),
          }
        : {}),
    }),
    // Una sola conexión: sin reconexión automática.
    pollingInterval: 0,
    timeoutBeforeConnection: 0,
    timeout,
  });

  let pendingCalendar: ChatCalendarProposal | null = null;
  let pendingProposal: ChatPlanProposal | null = null;
  let finished = false;
  const finish = (fn: () => void) => {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    signal?.removeEventListener('abort', cancel);
    es.removeAllEventListeners();
    es.close();
    fn();
  };

  const watchdog = setTimeout(
    () => finish(() => handlers.onError('Se interrumpió la respuesta.')),
    timeout,
  );
  const cancel = () => finish(() => undefined);
  signal?.addEventListener('abort', cancel, { once: true });

  es.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || finished) return;

    if (data.trim() === '[DONE]') {
      finish(() => {
        if (pendingCalendar) handlers.onCalendarProposal?.(pendingCalendar);
        if (pendingProposal) handlers.onProposal?.(pendingProposal);
        handlers.onDone();
      });
      return;
    }

    try {
      const parsed = JSON.parse(data) as { content?: string; error?: string };
      if (parsed.error) {
        finish(() => {
          if (parsed.error === 'response_incomplete' && handlers.onIncomplete)
            handlers.onIncomplete();
          else handlers.onError('Se interrumpió la respuesta.');
        });
        return;
      }
      if (parsed.content) {
        handlers.onChunk(parsed.content);
      }
    } catch {
      // Línea parcial o comentario keep-alive: ignorar.
    }
  });

  es.addEventListener('reasoning_summary', (event) => {
    if (finished || !event.data || !handlers.onReasoning) return;
    try {
      const { delta, part } = JSON.parse(event.data);
      if (typeof delta === 'string' && Number.isInteger(part) && part >= 0)
        handlers.onReasoning(delta, part);
    } catch {
      return;
    }
  });

  es.addEventListener('calendar_proposal', (event) => {
    if (finished || !calendar || !event.data) return;
    try {
      pendingCalendar = parseCalendarProposal(JSON.parse(event.data));
    } catch {
      pendingCalendar = null;
    }
  });

  es.addEventListener('proposal', (event) => {
    if (finished || !proposals || !event.data) return;
    try {
      pendingProposal = parseChatPlan(JSON.parse(event.data));
      if (!pendingProposal) finish(() => handlers.onError('Se interrumpió la propuesta.'));
    } catch {
      finish(() => handlers.onError('Se interrumpió la propuesta.'));
    }
  });

  es.addEventListener('close', () => {
    if (!finished) finish(() => handlers.onError('Se interrumpió la respuesta.'));
  });

  es.addEventListener('error', (event) => {
    const msg =
      'message' in event && event.message ? event.message : 'No se pudo conectar con el asistente.';
    finish(() => handlers.onError(msg));
  });

  return {
    cancel,
  };
};
