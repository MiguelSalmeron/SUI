/**
 * El lector se evalúa al importar el módulo porque Expo incrusta los valores en
 * build. Por eso cada caso recarga el módulo con su propio entorno.
 */
const readWith = (env: Record<string, string | undefined>) => {
  const previous = { ...process.env };
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  let mod: typeof import('../env');
  jest.isolateModules(() => {
    mod = require('../env');
  });
  Object.keys(process.env).forEach((key) => {
    if (!(key in previous)) delete process.env[key];
  });
  Object.assign(process.env, previous);
  return mod!;
};

describe('lectura de configuración pública', () => {
  it.each(['PENDING', 'pending', 'TODO', 'REPLACE_ME', '<CLAVE>', '  ', ''])(
    'trata %j como ausente',
    (value) => {
      const { readEnv } = readWith({ EXPO_PUBLIC_SENTRY_DSN: value });
      expect(readEnv('EXPO_PUBLIC_SENTRY_DSN')).toBe('');
    },
  );

  it('devuelve el valor real ya recortado', () => {
    const { readEnv } = readWith({
      EXPO_PUBLIC_CHAT_PROXY_URL: '  https://proxy.example.com  ',
    });
    expect(readEnv('EXPO_PUBLIC_CHAT_PROXY_URL')).toBe('https://proxy.example.com');
  });

  it('un flag sólo se activa con el literal exacto', () => {
    expect(readWith({ EXPO_PUBLIC_APP_ENV: 'true' }).readEnvFlag('EXPO_PUBLIC_APP_ENV')).toBe(true);
    expect(readWith({ EXPO_PUBLIC_APP_ENV: 'PENDING' }).readEnvFlag('EXPO_PUBLIC_APP_ENV')).toBe(
      false,
    );
    expect(readWith({ EXPO_PUBLIC_APP_ENV: '1' }).readEnvFlag('EXPO_PUBLIC_APP_ENV')).toBe(false);
  });

  it('no lanza si la variable no existe', () => {
    const { readEnv } = readWith({ EXPO_PUBLIC_SYNC_API_URL: undefined });
    expect(readEnv('EXPO_PUBLIC_SYNC_API_URL')).toBe('');
  });
});
