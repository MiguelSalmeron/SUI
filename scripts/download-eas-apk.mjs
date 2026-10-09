import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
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

const manifestPath = process.argv[2];
if (!manifestPath) {
  throw new Error('Uso: node scripts/download-eas-apk.mjs <build.json de eas build --json>');
}

const manifest = JSON.parse(await readFile(resolve(manifestPath), 'utf8'));
const build = Array.isArray(manifest) ? manifest[0] : manifest;

if (!build?.id) {
  throw new Error('El archivo de EAS no trae un build con id.');
}
if (build.status && build.status !== 'FINISHED') {
  throw new Error(`El build ${build.id} terminó en estado ${build.status}, no FINISHED.`);
}

// Para Android, `buildUrl` apunta al APK cuando el perfil pide buildType apk.
// El perfil `production` usa app-bundle, así que un bundle acá significaría
// que alguien cambió el perfil sin querer y/Android no lo instalaría.
const url = build.artifacts?.buildUrl;
if (!url) {
  throw new Error(`El build ${build.id} no expone buildUrl; no se puede publicar.`);
}
if (!url.endsWith('.apk')) {
  throw new Error(`El artefacto ${url} no es un APK; revisá el buildType del perfil EAS.`);
}

const response = await fetch(url, { redirect: 'follow' });
if (!response.ok) {
  throw new Error(`No se pudo descargar el APK (HTTP ${response.status}).`);
}

await mkdir(dirname(apkPath), { recursive: true });
await writeFile(apkPath, new Uint8Array(await response.arrayBuffer()));

console.log(`APK del build ${build.id} listo en apps/mobile/dist/descargas/sui.apk.`);
