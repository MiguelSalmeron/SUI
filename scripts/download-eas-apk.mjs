import { createWriteStream } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

/**
 * Baja el APK del build de EAS que dejó `eas build --json` en un archivo y lo
 * deja en `dist/descargas/sui.apk`, que es la ruta que publica Hosting.
 *
 * Se hace en dos pasos a propósito (`eas build` y esta descarga) porque el
 * workflow corre el export web en medio: si el APK se bajara antes, Expo
 * borraría `dist/` y lo llevaría con él.
 */

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apkPath = resolve(repoRoot, 'apps/mobile/dist/descargas/sui.apk');
const maxAttempts = 3;
const downloadTimeoutMs = 10 * 60 * 1000;

const manifestPath = process.argv[2];
if (!manifestPath) {
  throw new Error('Uso: node scripts/download-eas-apk.mjs <build.json de eas build --json>');
}

const manifest = JSON.parse(await readFile(resolve(manifestPath), 'utf8'));
const build = Array.isArray(manifest) ? manifest[0] : manifest;

if (!build?.id) {
  throw new Error('El archivo de EAS no trae un build con id.');
}
// El CLI emite el estado en minúsculas (`finished`), no como el enum
// GraphQL (`FINISHED`): se normaliza para no rechazar un build bueno.
const status = String(build.status ?? '')
  .toUpperCase()
  .replace('-', '_');
if (status && status !== 'FINISHED') {
  throw new Error(`El build ${build.id} terminó en estado ${build.status}, no finished.`);
}

// `applicationArchiveUrl` es la forma nueva y `buildUrl` la anterior; se
// acepta cualquiera para no depender de la versión del CLI de EAS.
const url = build.artifacts?.applicationArchiveUrl || build.artifacts?.buildUrl;
if (!url) {
  throw new Error(`El build ${build.id} no expone artefacto; no se puede publicar.`);
}
// Las URLs firmadas traen query (`?alt=media&token=…`), así que el sufijo se
// revisa sin query ni fragmento. Un bundle acá significaría que alguien cambió
// el perfil sin querer y Android no lo instalaría.
const pathname = new URL(url).pathname;
if (!pathname.endsWith('.apk')) {
  throw new Error(`El artefacto ${url} no es un APK; revisá el buildType del perfil EAS.`);
}

// El APK pesa decenas de MB: se transmite a disco en vez de cargarlo entero
// en memoria, con reintentos porque la descarga larga es lo más propenso a
// fallar de forma transitoria en CI.
await mkdir(dirname(apkPath), { recursive: true });
let lastError;
for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: AbortSignal.timeout(downloadTimeoutMs),
    });
    if (!response.ok || !response.body) {
      throw new Error(`No se pudo descargar el APK (HTTP ${response.status}).`);
    }
    await pipeline(Readable.fromWeb(response.body), createWriteStream(apkPath));
    lastError = null;
    break;
  } catch (error) {
    lastError = error;
    if (attempt < maxAttempts) {
      console.warn(`Intento ${attempt}/${maxAttempts} fallido; reintentando… (${error})`);
    }
  }
}
if (lastError) throw lastError;

console.log(`APK del build ${build.id} listo en apps/mobile/dist/descargas/sui.apk.`);
