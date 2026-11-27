import { CHAT_PLAN_CAPABILITY, parseChatPlan, type ChatPlanProposal } from '@sui/contracts';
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
  onProposal?: (proposal: ChatPlanProposal) => void;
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
    idToken = await user.getIdToken();
    // Sin techo: el token es opcional para el proxy en modo monitor.
    appCheckToken = await withTimeout(getAppCheckToken(), APP_CHECK_TIMEOUT_MS, '');
    if (auth.currentUser !== user) throw new Error('owner-changed');
  } catch {
    handlers.onError('Sesión no válida. Reinicia la app e inténtalo de nuevo.');
    return { cancel: () => undefined };
  }

  const es = new EventSource<'proposal'>(PROXY_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
    },
    body: JSON.stringify({
      messages: payload,
      ...(proposals ? { capabilities: [CHAT_PLAN_CAPABILITY], localDate: localDateKey() } : {}),
    }),
    // Una sola conexión: sin reconexión automática.
    pollingInterval: 0,
    timeout: proposals ? 95000 : 30000,
  });

  let pendingProposal: ChatPlanProposal | null = null;
  let finished = false;
  const finish = (fn: () => void) => {
    if (finished) return;
    finished = true;
    es.removeAllEventListeners();
    es.close();
    fn();
  };

  es.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || finished) return;

    if (data.trim() === '[DONE]') {
      finish(() => {
        if (pendingProposal) handlers.onProposal?.(pendingProposal);
        handlers.onDone();
      });
      return;
    }

    try {
      const parsed = JSON.parse(data) as { content?: string; error?: string };
      if (parsed.error) {
        finish(() => handlers.onError('Se interrumpió la respuesta.'));
        return;
      }
      if (parsed.content) {
        handlers.onChunk(parsed.content);
      }
    } catch {
      // Línea parcial o comentario keep-alive: ignorar.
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
    cancel: () => finish(() => undefined),
  };
};
