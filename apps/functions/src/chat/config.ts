import { defineInt, defineSecret, defineString } from 'firebase-functions/params';

export const AZURE_OPENAI_API_KEY = defineSecret('AZURE_OPENAI_API_KEY');
export const AZURE_MODEL = defineString('AZURE_MODEL', { default: 'gpt-5-mini' });
export const MIN_INSTANCES = defineInt('CHAT_MIN_INSTANCES', { default: 0 });
export const APP_CHECK_MODE = defineString('APP_CHECK_MODE', { default: 'monitor' });
export const ALLOWED_ORIGINS = defineString('ALLOWED_ORIGINS', {
  default: 'http://localhost:8081,https://xsui.web.app,https://xsui.firebaseapp.com',
});

export const AZURE_URL = 'https://raiz.services.ai.azure.com/openai/v1/chat/completions';
export const CHAT_RESPONSES_ENABLED = defineString('CHAT_RESPONSES_ENABLED', { default: 'false' });
export const AZURE_RESPONSES_URL = AZURE_URL.replace('/chat/completions', '/responses');
export const MAX_MESSAGES = 12;
export const MAX_CHARS_PER_MESSAGE = 2000;
export const MAX_OUTPUT_TOKENS = 600;
export const UPSTREAM_TIMEOUT_MS = 90_000;
export const RATE_LIMIT_WINDOW_MIN = 60;
export const RATE_LIMIT_MAX_REQUESTS = 30;
/**
 * Cupo por IP. Es la dimensión que sí acota a un cliente que fabrica cuentas
 * anónimas nuevas: el `uid` es gratuito de obtener, la IP no. Más alto que el
 * del usuario porque una IP puede compartirse (NAT de oficina o domicilio).
 */
export const RATE_LIMIT_MAX_REQUESTS_PER_IP = defineInt('RATE_LIMIT_MAX_REQUESTS_PER_IP', {
  default: 120,
});
