import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mobileRoot = resolve(repoRoot, 'apps/mobile');
const distRoot = resolve(mobileRoot, 'dist');
const expoIndexPath = resolve(distRoot, 'index.html');
const appRoot = resolve(distRoot, 'app');

const expoIndex = await readFile(expoIndexPath, 'utf8');
const bundlePath = expoIndex.match(/<script\s+src=["']([^"']+\.js)["']/i)?.[1];

if (!bundlePath) {
  throw new Error('No se encontró el JavaScript web exportado por Expo.');
}

const landingTemplate = await readFile(resolve(mobileRoot, 'web/landing.html'), 'utf8');
if (!landingTemplate.includes('__EXPO_WEB_BUNDLE_URL__')) {
  throw new Error('La portada no tiene el marcador para completar OAuth web.');
}

await mkdir(appRoot, { recursive: true });
await writeFile(resolve(appRoot, 'index.html'), expoIndex);

const landingHtml = landingTemplate.replace('__EXPO_WEB_BUNDLE_URL__', JSON.stringify(bundlePath));
await writeFile(expoIndexPath, landingHtml);

await mkdir(resolve(distRoot, 'brand'), { recursive: true });
await copyFile(
  resolve(mobileRoot, 'assets/brand/sui-isologo.png'),
  resolve(distRoot, 'brand/sui-isologo.png'),
);
await mkdir(resolve(distRoot, 'fonts'), { recursive: true });
await copyFile(
  resolve(mobileRoot, 'assets/fonts/Poppins-Medium.ttf'),
  resolve(distRoot, 'fonts/Poppins-Medium.ttf'),
);

// El póster de descarga se arma acá para que `npm run export:web` deje
// `/app/descargas/apk` listo aunque todavía no exista APK. El workflow de
// release vuelve a correr `prepare-apk-download.mjs` después de bajar el
// artefacto de EAS, así que acá sólo hace falta la primera pasada.
const { prepareApkDownloadPage } = await import('./prepare-apk-download.mjs');
await prepareApkDownloadPage();

console.log(`Portada web preparada; app Expo disponible en /app/ (${bundlePath}).`);
