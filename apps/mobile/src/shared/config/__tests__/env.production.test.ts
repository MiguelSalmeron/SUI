import { readEnv } from '@/shared/config/env';

/**
 * Regresión del corte del chat en producción.
 *
 * `EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY=PENDING` y
 * `EXPO_PUBLIC_SENTRY_DSN=PENDING` se incrustaron al bundle publicado y
 * arrancaron reCAPTCHA y Sentry con datos inválidos; además el chat esperaba un
 * token de App Check que nunca llegaba y moría con «Se cortó la conexión».
 *
 * El contrato que fijan estas pruebas: un marcador nunca vale como configuración.
 */
const loadWith = (env: Record<string, string>) => {
  const previous = { ...process.env };
  Object.assign(process.env, env);
  let mod: typeof import('@/shared/config/env') | undefined;
  jest.isolateModules(() => {
    mod = require('@/shared/config/env');
  });
  Object.keys(process.env).forEach((key) => {
    if (!(key in previous)) delete process.env[key];
  });
  Object.assign(process.env, previous);
  return mod!;
};

describe('configuración publicada', () => {
  it('nunca toma PENDING como clave de App Check ni como DSN', () => {
    const env = loadWith({
      EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY: 'PENDING',
      EXPO_PUBLIC_SENTRY_DSN: 'PENDING',
    });
    expect(env.readEnv('EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY')).toBe('');
    expect(env.readEnv('EXPO_PUBLIC_SENTRY_DSN')).toBe('');
  });

  it('la URL del proxy es HTTPS real o vacía, nunca un marcador', () => {
    const env = loadWith({ EXPO_PUBLIC_CHAT_PROXY_URL: 'PENDING' });
    expect(env.readEnv('EXPO_PUBLIC_CHAT_PROXY_URL')).toBe('');

    const real = loadWith({ EXPO_PUBLIC_CHAT_PROXY_URL: 'https://chatproxy.example.com' });
    expect(real.readEnv('EXPO_PUBLIC_CHAT_PROXY_URL')).toBe('https://chatproxy.example.com');
  });

  it('el bundle actual no publica marcadores de configuración', () => {
    // Con el entorno real de build: lo que se despliegue no debe traer PENDING.
    expect(readEnv('EXPO_PUBLIC_FIREBASE_APP_CHECK_SITE_KEY')).not.toBe('PENDING');
    expect(readEnv('EXPO_PUBLIC_SENTRY_DSN')).not.toBe('PENDING');
  });
});
