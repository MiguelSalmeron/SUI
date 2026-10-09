import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mobileRoot = resolve(repoRoot, 'apps/mobile');
const distRoot = resolve(mobileRoot, 'dist');
const descargasRoot = resolve(distRoot, 'descargas');
const apkPath = resolve(descargasRoot, 'sui.apk');
const pagePath = resolve(descargasRoot, 'apk/index.html');

/**
 * La página de descarga es HTML plano a propósito: no depende del bundle de
 * Expo ni de la app nativa, así que se puede publicar aunque `expo export` no
 * haya corrido. El botón real se inyecta acá porque el APK es un artefacto de
 * build que llega por separado (el workflow lo baja de EAS y lo deja en
 * `dist/descargas/sui.apk` justo antes de desplegar Hosting).
 */

const escapeHtml = (value) =>
  value.replace(
    /[&<>"']/gu,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );

const formatMegabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

const formatDate = (date) =>
  new Intl.DateTimeFormat('es-NI', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);

const downloadIcon = `<svg class="cta-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3.75v11.5m0 0 4.5-4.5M12 15.25l-4.5-4.5M4.75 19.25h14.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export async function prepareApkDownloadPage() {
  const template = await readFile(resolve(mobileRoot, 'web/descargas-apk.html'), 'utf8');
  for (const marker of ['__APK_CTA__', '__APK_META__']) {
    if (!template.includes(marker)) {
      throw new Error(`La página de descargas no tiene el marcador ${marker}.`);
    }
  }

  const appJson = JSON.parse(await readFile(resolve(mobileRoot, 'app.json'), 'utf8'));
  const version = String(appJson.expo?.version ?? '').trim();
  const versionCode = String(appJson.expo?.android?.versionCode ?? 0);

  let cta = `<span class="cta" aria-disabled="true">Descárgala${downloadIcon}</span>`;
  let meta =
    'La versión para Android se publica automáticamente en cada despliegue. Vuelve en un momento.';

  const apkStats = await stat(apkPath).catch(() => null);
  const apkExists = apkStats?.isFile() ?? false;

  if (apkExists && !version) {
    // Hay binario pero `app.json` no declara versión: preferimos un botón
    // deshabilitado a publicar un APK sin número de release que el instalador
    // usaría para reemplazar una versión anterior.
    console.warn(
      'Hay APK en dist/descargas pero app.json no declara versión: botón deshabilitado.',
    );
  } else if (apkExists) {
    // El APK pesa decenas de MB: el hash se calcula en streaming en vez de
    // cargarlo entero en memoria.
    const digest = await new Promise((resolveDigest, rejectDigest) => {
      const hash = createHash('sha256');
      createReadStream(apkPath)
        .on('error', rejectDigest)
        .on('data', (chunk) => hash.update(chunk))
        .on('end', () => resolveDigest(hash.digest('hex').slice(0, 12)));
    });

    cta = `<a class="cta" href="/descargas/sui.apk" download="sui-${escapeHtml(version)}.apk" data-version="${escapeHtml(version)}" data-version-code="${versionCode}">Descárgala${downloadIcon}</a>`;
    meta = [
      `Versión ${escapeHtml(version)} (${versionCode})`,
      formatMegabytes(apkStats.size),
      `publicada el ${formatDate(apkStats.mtime)}`,
      `sha256 ${digest}`,
    ].join(' · ');
  }

  await mkdir(dirname(pagePath), { recursive: true });
  await writeFile(
    pagePath,
    template.replace('__APK_CTA__', cta).replace('__APK_META__', `<span>${meta}</span>`),
  );

  const fontsRoot = resolve(distRoot, 'fonts');
  await mkdir(fontsRoot, { recursive: true });
  // La portada sólo usa Poppins-Medium; el póster de descarga además necesita la
  // Fredoka One del titular y las variantes bolder del subtítulo y el botón.
  for (const font of ['FredokaOne-Regular.ttf', 'Poppins-Medium.ttf', 'Poppins-SemiBold.ttf']) {
    await copyFile(resolve(mobileRoot, `assets/fonts/${font}`), resolve(fontsRoot, font));
  }

  console.log(
    apkExists
      ? `Página de descargas lista en /app/descargas/apk (versión ${version}, ${formatMegabytes(apkStats.size)}).`
      : 'Página de descargas lista en /app/descargas/apk sin APK: botón deshabilitado.',
  );
}

// Permite correrlo suelto: el workflow de release lo invoca después de bajar el
// artefacto de EAS, cuando `dist/` ya existe pero la página quedó desactualizada.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareApkDownloadPage();
}
