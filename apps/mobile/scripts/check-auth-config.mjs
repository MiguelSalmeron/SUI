import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const platform =
  process.argv.slice(2).find((arg) => !arg.startsWith('--')) || process.env.EAS_BUILD_PLATFORM;

if (!['web', 'android', 'ios'].includes(platform)) {
  console.error('Indicá plataforma: web, android o ios.');
  process.exit(1);
}

if (!process.argv.includes('--no-dotenv')) {
  const mode = process.env.NODE_ENV || 'production';
  for (const name of [`.env.${mode}.local`, '.env.local', `.env.${mode}`, '.env']) {
    const path = resolve(root, name);
    if (existsSync(path)) process.loadEnvFile(path);
  }
}

const required = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
  'EXPO_PUBLIC_CONNECTIONS_API_URL',
];
if (platform !== 'web') {
  required.push(
    'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID',
    `EXPO_PUBLIC_GOOGLE_${platform.toUpperCase()}_CLIENT_ID`,
  );
}

const invalid = required.filter((key) => {
  const value = process.env[key]?.trim();
  return !value || /REPLACE_|missing\.apps\.googleusercontent\.com/i.test(value);
});
for (const key of required.filter((key) => key.endsWith('_CLIENT_ID'))) {
  if (process.env[key] && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(process.env[key].trim())) {
    invalid.push(key);
  }
}
const api = process.env.EXPO_PUBLIC_CONNECTIONS_API_URL?.trim();
if (api) {
  try {
    const url = new URL(api);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      invalid.push('EXPO_PUBLIC_CONNECTIONS_API_URL');
    }
  } catch {
    invalid.push('EXPO_PUBLIC_CONNECTIONS_API_URL');
  }
}

if (invalid.length) {
  console.error(
    `Config de acceso incompleta (${platform}):\n- ${[...new Set(invalid)].join('\n- ')}`,
  );
  process.exit(1);
}
console.log(`Config de acceso válida (${platform}).`);
