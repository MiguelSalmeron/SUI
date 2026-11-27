/**
 * Lectura de configuración pública con placeholders descartados.
 *
 * Las variables `EXPO_PUBLIC_*` se incrustan en el bundle al compilar, así que
 * el acceso tiene que ser literal (`process.env.NOMBRE`): Expo no resuelve
 * accesos dinámicos y el linter lo prohíbe.
 *
 * Un `.env.local` sin llenar dejó `PENDING` dentro del JavaScript publicado, y
 * eso no es «vacío»: arrancó reCAPTCHA con una clave falsa (que falla con 400),
 * Sentry con un DSN inválido y el chat colgado esperando un token de App Check
 * que nunca llegaba. Por eso un valor de relleno se trata igual que ausente: es
 * preferible que una integración opcional no arranque a que arranque rota.
 */

/** Marcadores que nunca son configuración real. */
const PLACEHOLDER = /^(pending|todo|tbd|placeholder|changeme|xxx+|\.\.\.|)$/i;

const clean = (raw: string | undefined): string => {
  const value = raw?.trim() ?? '';
  if (!value || PLACEHOLDER.test(value)) return '';
  // Los `.env.example` usan `<...>` o `REPLACE_...`; cualquiera de los dos sobra.
  if (value.includes('REPLACE_') || /^<.*>$/.test(value)) return '';
  return value;
};

/** Sólo las claves que la app lee. Agregar una acá es el paso obligatorio. */
const RAW = {
  EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
  EXPO_PUBLIC_CHAT_PROXY_URL: process.env.EXPO_PUBLIC_CHAT_PROXY_URL,
  EXPO_PUBLIC_CONNECTIONS_API_URL: process.env.EXPO_PUBLIC_CONNECTIONS_API_URL,
  EXPO_PUBLIC_SYNC_API_URL: process.env.EXPO_PUBLIC_SYNC_API_URL,
  EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
  EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: process.env.EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY,
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
} as const;

export type PublicEnvKey = keyof typeof RAW;

/**
 * Devuelve el valor limpio, o cadena vacía si falta o es un marcador.
 * Nunca lanza: la app debe arrancar aunque la configuración esté incompleta.
 */
export const readEnv = (name: PublicEnvKey): string => clean(RAW[name]);

/** `true` sólo con el literal exacto; un placeholder nunca activa un flag. */
export const readEnvFlag = (name: PublicEnvKey): boolean => readEnv(name) === 'true';
