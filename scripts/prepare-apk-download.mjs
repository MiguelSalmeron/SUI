import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const mobileRoot = resolve(repoRoot, 'apps/mobile');
const distRoot = resolve(mobileRoot, 'dist');
const descargasRoot = resolve(distRoot, 'descargas');
const apkPath = resolve(descargasRoot, 'sui.apk');
const pagePath = resolve(descargasRoot, 'apk/index.html');
const latestPath = resolve(descargasRoot, 'latest.json');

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

export async function prepareApkDownloadPage(manifestPath = null) {
  const template = await readFile(resolve(mobileRoot, 'web/descargas-apk.html'), 'utf8');
  for (const marker of ['__APK_CTA__', '__APK_META__']) {
    if (!template.includes(marker)) {
      throw new Error(`La página de descargas no tiene el marcador ${marker}.`);
    }
  }

  const appJson = JSON.parse(await readFile(resolve(mobileRoot, 'app.json'), 'utf8'));
  let version = String(appJson.expo?.version ?? '').trim();
  let versionCodeRaw = appJson.expo?.android?.versionCode ?? 0;

  // Manifiesto opcional (`eas build --json`): de acá salen el build id, el
  // git sha y la versión real que compiló EAS. Hace falta porque `eas.json`
  // usa `appVersionSource: remote` y el `versionCode` lo incrementa EAS en su
  // lado: el de `app.json` queda viejo (1 mientras el APK va por 12) y el
  // instalador necesita el real para reemplazar la build anterior.
  let buildId = '';
  let gitSha = '';
  if (manifestPath) {
    const manifest = JSON.parse(await readFile(resolve(manifestPath), 'utf8'));
    const build = Array.isArray(manifest) ? manifest[0] : manifest;
    buildId = build?.id ?? '';
    gitSha = build?.gitCommitHash ?? '';
    version = String(build?.appVersion ?? version).trim();
    versionCodeRaw = build?.appBuildVersion ?? versionCodeRaw;
  }
  // En `latest.json` el versionCode va como número (tipo estable para quien lo
  // consuma); en el HTML se interpola como texto.
  const versionCode = Number(versionCodeRaw);
  const versionCodeText = String(versionCode);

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
    // cargarlo entero en memoria. Completo para `latest.json`; la página
    // muestra solo los primeros 12.
    const digest = await new Promise((resolveDigest, rejectDigest) => {
      const hash = createHash('sha256');
      createReadStream(apkPath)
        .on('error', rejectDigest)
        .on('data', (chunk) => hash.update(chunk))
        .on('end', () => resolveDigest(hash.digest('hex')));
    });

    cta = `<a class="cta" href="/descargas/sui.apk" download="sui-${escapeHtml(version)}.apk" data-version="${escapeHtml(version)}" data-version-code="${escapeHtml(versionCodeText)}">Descárgala${downloadIcon}</a>`;
    meta = [
      `Versión ${escapeHtml(version)} (${escapeHtml(versionCodeText)})`,
      formatMegabytes(apkStats.size),
      `publicada el ${formatDate(apkStats.mtime)}`,
      `sha256 ${digest.slice(0, 12)}`,
    ].join(' · ');

    // Manifiesto máquina-legible: trazabilidad de qué commit está en la calle
    // y base para el chequeo de actualizaciones in-app. Solo con APK
    // versionado; sin versión no hay release que declarar.
    const latest = {
      version,
      versionCode,
      sizeBytes: apkStats.size,
      sizeMB: Number((apkStats.size / 1024 / 1024).toFixed(1)),
      sha256: digest,
      buildId,
      gitSha,
      publishedAt: apkStats.mtime.toISOString(),
      url: '/descargas/sui.apk',
    };
    await writeFile(latestPath, `${JSON.stringify(latest, null, 2)}\n`);
  } else {
    // Sin APK no hay release: se borra el manifiesto viejo para no anunciar
    // una versión que ya no está en dist/.
    await unlink(latestPath).catch(() => undefined);
  }

  await mkdir(dirname(pagePath), { recursive: true });
  // El reemplazo usa función y no string: `String.replace` interpreta `$` en
  // el reemplazo (`$&`, `$'`…) y la versión viene de `app.json`, donde un `$`
  // válido rompería el HTML sin avisar.
  const withCta = (html) => html.replace('__APK_CTA__', () => cta);
  const withMeta = (html) => html.replace('__APK_META__', () => `<span>${meta}</span>`);
  await writeFile(pagePath, withMeta(withCta(template)));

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
// artefacto de EAS pasándole el `build.json`, cuando `dist/` ya existe pero la
// página quedó desactualizada.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareApkDownloadPage(process.argv[2] ?? null);
}
