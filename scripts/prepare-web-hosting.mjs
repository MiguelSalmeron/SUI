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

/**
 * Manifest PWA con atajos (idea 3 del plan de mejora): los URLs de los
 * atajos son el mapa canónico de `src/application/navigation/linking.ts`
 * (tags `app/{inicio|metas|habitos|agenda|chat|enfoque}`), que Firebase
 * reescribe a la app exportada y que el scheme nativo `sui://app/...`
 * comparte. Las etiquetas van bilingües porque el manifest no tiene i18n en
 * runtime: es un documento estático.
 */
const runPwaManifest = async () => {
  const iconSource = resolve(mobileRoot, 'assets/icon.png');
  const iconTarget = resolve(distRoot, 'app', 'icons', 'icon.png');
  await mkdir(resolve(distRoot, 'app', 'icons'), { recursive: true });
  await copyFile(iconSource, iconTarget);
  const icon = await readFile(iconSource);
  // IHDR del PNG: firma 8 bytes + longitud 4 + tipo 4 → ancho en 16, alto en 20.
  const sizes = `${icon.readUInt32BE(16)}x${icon.readUInt32BE(20)}`;

  const manifest = {
    name: 'Sui',
    short_name: 'Sui',
    description:
      'Organiza lo importante, construye constancia y decide el siguiente paso con calma.',
    id: '/app/index.html',
    start_url: '/app/index.html',
    scope: '/',
    display: 'standalone',
    lang: 'es',
    background_color: '#0B132B',
    theme_color: '#0B132B',
    icons: [{ src: '/app/icons/icon.png', sizes, type: 'image/png', purpose: 'any' }],
    shortcuts: [
      { name: 'Enfocar sesión · Focus session', url: '/app/enfoque' },
      { name: 'Nueva meta · New goal', url: '/app/metas?create=1' },
      { name: 'Nuevo hábito · New habit', url: '/app/habitos?create=1' },
      { name: 'Agenda · Calendar', url: '/app/agenda' },
    ],
  };
  await writeFile(resolve(distRoot, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // Sin `<link rel="manifest">` el navegador ni lo considera; se inyecta en la
  // app exportada y en la portada, sólo si aún no lo trae por otra vía.
  const withManifestLink = (html) =>
    html.includes('rel="manifest"')
      ? html
      : html.replace('</head>', '  <link rel="manifest" href="/manifest.json">\n</head>');

  const appHtml = await readFile(resolve(appRoot, 'index.html'), 'utf8');
  await writeFile(resolve(appRoot, 'index.html'), withManifestLink(appHtml));
  const landingHtmlFinal = await readFile(expoIndexPath, 'utf8');
  await writeFile(expoIndexPath, withManifestLink(landingHtmlFinal));
};

await runPwaManifest();

// El póster de descarga se arma acá para que `npm run export:web` deje
// `/app/descargas/apk` listo aunque todavía no exista APK. El workflow de
// release vuelve a correr `prepare-apk-download.mjs` después de bajar el
// artefacto de EAS, así que acá sólo hace falta la primera pasada.
const { prepareApkDownloadPage } = await import('./prepare-apk-download.mjs');
await prepareApkDownloadPage();

console.log(`Portada web preparada; app Expo disponible en /app/ (${bundlePath}).`);
