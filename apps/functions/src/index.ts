import { CHAT_PLAN_CAPABILITY, parseChatCalendarContext } from '@sui/contracts';
import { CHAT_CALENDAR_WRITES_ENABLED } from './connections/googleCalendar';
import { calendarInstructions, proposalInstructions } from './chat/proposal';
import { onRequest } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { authenticateBearer } from './chat/auth';
import { openAzureStream, isUpstreamTimeout } from './chat/azure';
import {
  AZURE_MODEL,
  AZURE_OPENAI_API_KEY,
  CHAT_RESPONSES_ENABLED,
  MIN_INSTANCES,
} from './chat/config';
import { checkRateLimit } from './chat/rateLimit';
import { relayAzureSse } from './chat/sse';
import { sanitizeMessages } from './chat/validation';
import { setCorsHeaders } from './http/cors';
import { verifyAppCheckHeader } from './http/appCheck';
import { clientIp } from './http/clientIp';

export {
  googleCalendarConnect,
  googleCalendarDisconnect,
  googleCalendarStatus,
  googleCalendarSync,
  googleCalendarChatRead,
  googleCalendarChatWrite,
  googleMirrorDelete,
  googleMirrorUpsert,
} from './connections/googleCalendar';
export {
  googleTasksConnect,
  googleTasksDisconnect,
  googleTasksStatus,
  googleTasksSync,
  googleTasksMirrorDelete,
  googleTasksMirrorUpsert,
} from './connections/googleTasks';
export { deleteAccount } from './account/deleteAccount';
export { syncProductivity } from './productivity/endpoint';

/**
 * Proxy autenticado de Firebase para las respuestas de chat en streaming de
 * Azure OpenAI.
 *
 * Los secretos se quedan del lado del servidor: la validación, el límite de
 * peticiones, el acceso al upstream y la normalización de SSE viven aislados
 * bajo el módulo `chat`.
 */
export const chatProxy = onRequest(
  {
    secrets: [AZURE_OPENAI_API_KEY],
    cors: false,
    minInstances: MIN_INSTANCES,
    timeoutSeconds: 120,
    memory: '256MiB',
  },
  async (request, response): Promise<void> => {
    if (!setCorsHeaders(request, response)) {
      response.status(403).json({ error: 'Origin not allowed' });
      return;
    }
    logger.info('chatProxy invoked', {
      method: request.method,
      path: request.path,
      hasBody: Boolean(request.body),
    });

    if (request.method === 'OPTIONS') {
      response.status(204).send('');
      return;
    }

    if (request.method !== 'POST') {
      logger.warn('405 method not allowed', { method: request.method });
      response.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const appCheckOk = await verifyAppCheckHeader(
      typeof request.headers['x-firebase-appcheck'] === 'string'
        ? request.headers['x-firebase-appcheck']
        : undefined,
      'chatProxy',
    );
    if (!appCheckOk) {
      response.status(401).json({ error: 'Invalid App Check token' });
      return;
    }

    const authentication = await authenticateBearer(request.headers.authorization);
    if (!authentication.ok) {
      if (authentication.reason === 'missing') {
        logger.warn('401 missing bearer', {
          authHeaderLen: authentication.authHeaderLength,
        });
        response.status(401).json({ error: 'Missing Authorization bearer token' });
        return;
      }

      logger.error('401 token verify failed', {
        errorMsg:
          authentication.error instanceof Error
            ? authentication.error.message
            : String(authentication.error),
        errorName: authentication.error instanceof Error ? authentication.error.name : 'Unknown',
        tokenLen: authentication.tokenLength,
      });
      response.status(401).json({ error: 'Invalid token' });
      return;
    }

    logger.info('ID token verified ok', { uid: authentication.uid });
    const rateLimit = await checkRateLimit({
      uid: authentication.uid,
      clientIp: clientIp(request),
    });
    if (!rateLimit.allowed) {
      logger.warn('429 rate limited', {
        uid: authentication.uid,
        scope: rateLimit.scope,
        retryAfterSec: rateLimit.retryAfterSec,
      });
      response.set('Retry-After', String(rateLimit.retryAfterSec));
      response.status(429).json({
        error: 'Rate limit exceeded',
        retryAfterSec: rateLimit.retryAfterSec,
      });
      return;
    }

    const messages = sanitizeMessages(request.body?.messages);
    if (!messages) {
      logger.warn('400 invalid messages', {
        bodyType: typeof request.body,
        bodyKeys: request.body ? Object.keys(request.body) : [],
      });
      response.status(400).json({ error: "Invalid 'messages' payload" });
      return;
    }

    logger.info('messages ok', { count: messages.length, model: AZURE_MODEL.value() });

    const calendar = parseChatCalendarContext(request.body?.calendar);
    if (request.body?.calendar && !calendar) {
      response.status(400).json({ error: 'invalid_calendar_context' });
      return;
    }
    const calendarWrite =
      calendar &&
      CHAT_CALENDAR_WRITES_ENABLED.value() === 'true' &&
      (calendar.purpose === 'create' || calendar.purpose === 'move')
        ? calendar
        : null;
    const proposals =
      !calendarWrite &&
      Array.isArray(request.body?.capabilities) &&
      request.body.capabilities.includes(CHAT_PLAN_CAPABILITY);
    const responses =
      CHAT_RESPONSES_ENABLED.value() === 'true' &&
      Array.isArray(request.body?.capabilities) &&
      request.body.capabilities.includes('chat_reasoning_summary_v1');
    const disconnect = new AbortController();
    response.once('close', () => {
      if (!response.writableEnded) disconnect.abort();
    });
    let upstream: Response;
    try {
      const upstreamMessages = [...messages];
      if (proposals)
        upstreamMessages.unshift({
          role: 'system',
          content: proposalInstructions(request.body?.localDate),
        });
      if (calendar) {
        upstreamMessages.unshift({
          role: 'system',
          content: calendarInstructions(calendar, !!calendarWrite),
        });
      }
      upstream = await openAzureStream(
        upstreamMessages,
        proposals || !!calendarWrite,
        responses,
        disconnect.signal,
      );
    } catch (error) {
      if (disconnect.signal.aborted) return;
      const timeout = isUpstreamTimeout(error);
      logger.error('Failed to reach Azure OpenAI', {
        isTimeout: timeout,
        error: error instanceof Error ? error.message : String(error),
      });
      response
        .status(timeout ? 504 : 502)
        .json({ error: timeout ? 'Upstream timeout' : 'Upstream connection failed' });
      return;
    }

    if (disconnect.signal.aborted) return;
    if (!upstream.ok || !upstream.body) {
      logger.error('Azure upstream non-ok', {
        status: upstream.status,
        statusText: upstream.statusText,
        model: AZURE_MODEL.value(),
      });
      response.status(502).json({
        error: 'Upstream error',
        status: upstream.status,
      });
      return;
    }

    logger.info('Azure stream opened ok', { status: upstream.status });
    response.set('Content-Type', 'text/event-stream; charset=utf-8');
    response.set('Cache-Control', 'no-cache, no-transform');
    response.set('Connection', 'keep-alive');
    response.set('X-Accel-Buffering', 'no');
    response.flushHeaders();

    await relayAzureSse(upstream, response, proposals, responses, disconnect.signal, calendarWrite);
  },
);

export { updateIdentity } from './profile/updateIdentity';
