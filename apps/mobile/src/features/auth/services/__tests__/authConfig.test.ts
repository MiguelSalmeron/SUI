import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const script = resolve(__dirname, '../../../../../scripts/check-auth-config.mjs');
const config = {
  EXPO_PUBLIC_FIREBASE_API_KEY: 'api-prueba',
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'prueba.firebaseapp.com',
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'prueba',
  EXPO_PUBLIC_FIREBASE_APP_ID: 'app-prueba',
  EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-prueba.apps.googleusercontent.com',
  EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: 'android-prueba.apps.googleusercontent.com',
  EXPO_PUBLIC_CONNECTIONS_API_URL: 'https://api.example.com',
};
const run = (platform: string, overrides: Record<string, string> = {}) =>
  spawnSync(process.execPath, [script, platform, '--no-dotenv'], {
    encoding: 'utf8',
    env: { ...process.env, ...config, ...overrides },
  });

describe('config obligatoria antes de exportar', () => {
  it.each(['web', 'android'])('acepta config completa %s', (platform) => {
    expect(run(platform).status).toBe(0);
  });

  it.each(['EXPO_PUBLIC_CONNECTIONS_API_URL', 'EXPO_PUBLIC_FIREBASE_APP_ID'])(
    'bloquea web sin %s, sin exponer valores',
    (key) => {
      const result = run('web', { [key]: '' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(key);
      expect(result.stderr).not.toContain(config.EXPO_PUBLIC_FIREBASE_API_KEY);
    },
  );

  it('web con Firebase no necesita client ID externo', () => {
    expect(run('web', { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '' }).status).toBe(0);
  });

  it('bloquea APK sin ID nativo', () => {
    expect(run('android', { EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID: '' }).status).toBe(1);
  });

  it('rechaza placeholder y API sin HTTPS', () => {
    const result = run('android', {
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'missing.apps.googleusercontent.com',
      EXPO_PUBLIC_CONNECTIONS_API_URL: 'http://api.example.com',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID');
    expect(result.stderr).toContain('EXPO_PUBLIC_CONNECTIONS_API_URL');
  });

  it('hook EAS toma plataforma del ambiente', () => {
    const result = spawnSync(process.execPath, [script, '--no-dotenv'], {
      encoding: 'utf8',
      env: { ...process.env, ...config, EAS_BUILD_PLATFORM: 'android' },
    });
    expect(result.status).toBe(0);
  });
});
