#!/usr/bin/env node
/**
 * Verifica que la página de descargas publicada apunte a un APK real.
 *
 * El catch-all de la SPA hacía que cualquier archivo inexistente respondiera
 * 200 con la portada en HTML (y, en el caso del APK, con el Content-Type de
 * Android encima). Un `curl --head` daba verde mientras la página pública
 * seguía con el botón deshabilitado. Por eso acá se revisa el contenido, no el
 * código HTTP a secas: enlace real en el HTML, manifiesto JSON parseable y un
 * APK que pese exactamente lo que el manifiesto declara.
 *
 * Uso:
 *   node scripts/verify-apk-download.mjs [baseUrl]
 *
 * Sin argumentos apunta a producción; en pruebas locales se le pasa
 * `http://localhost:8765` (o el puerto donde esté servido `dist/`).
 */

const baseUrl = (process.argv[2] ?? 'https://xsui.app').replace(/\/+$/u, '');

const pedir = async (pathname, init) => {
  const url = `${baseUrl}${pathname}`;
  const response = await fetch(url, { redirect: 'follow', ...init });
  return { response, url };
};

const verificarPagina = async () => {
  const { response, url } = await pedir('/app/descargas/apk');
  if (response.status !== 200) {
    throw new Error(`La página de descargas responde ${response.status} en ${url}.`);
  }
  const html = await response.text();
  if (html.includes('__APK_')) {
    throw new Error('La página tiene marcadores sin reemplazar.');
  }
  if (html.includes('aria-disabled="true"')) {
    throw new Error('El botón está deshabilitado: falta el APK o la versión en app.json.');
  }
  if (!html.includes('href="/descargas/sui.apk"')) {
    throw new Error('La página no enlaza a /descargas/sui.apk.');
  }
};

const verificarManifiesto = async () => {
  const { response, url } = await pedir('/descargas/latest.json');
  if (!response.ok) {
    throw new Error(`El manifiesto responde ${response.status} en ${url}.`);
  }
  // Sin el catch-all de la SPA, un `latest.json` ausente ya da 404. Esta
  // revisión del Content-Type cubre el otro caso: un rewrite futuro que vuelva
  // a devolver HTML con 200 y haga fallar el JSON de forma confusa.
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(`latest.json llega como "${contentType}", no como JSON.`);
  }

  let latest;
  try {
    latest = JSON.parse(await response.text());
  } catch {
    throw new Error('latest.json no es JSON válido.');
  }

  if (typeof latest.version !== 'string' || latest.version.trim() === '') {
    throw new Error('latest.json no declara versión.');
  }
  if (!Number.isInteger(latest.sizeBytes) || latest.sizeBytes < 1024 * 1024) {
    throw new Error(`latest.json declara un tamaño raro: ${latest.sizeBytes} bytes.`);
  }
  if (!/^[\da-f]{64}$/u.test(latest.sha256 ?? '')) {
    throw new Error('latest.json no trae un sha256 completo.');
  }
  if (latest.url !== '/descargas/sui.apk') {
    throw new Error(`latest.json apunta a ${latest.url}, no al APK publicado.`);
  }
  return latest;
};

const verificarApk = async (latest) => {
  // Hosting comprime el APK con gzip cuando el cliente lo acepta, y entonces
  // `content-length` es el tamaño comprimido (la mitad, más o menos) y no el
  // del archivo que se instala. Con `identity` se pide el peso real.
  const { response, url } = await pedir('/descargas/sui.apk', {
    method: 'HEAD',
    headers: { 'accept-encoding': 'identity' },
  });
  if (response.status !== 200) {
    throw new Error(`El APK responde ${response.status} en ${url}.`);
  }
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.startsWith('application/vnd.android.package-archive')) {
    throw new Error(`El APK llega como "${contentType}": el hosting devolvió otra cosa.`);
  }
  const contentLength = Number(response.headers.get('content-length'));
  if (!Number.isFinite(contentLength) || contentLength !== latest.sizeBytes) {
    throw new Error(
      `El APK pesa ${contentLength} bytes pero latest.json declara ${latest.sizeBytes}.`,
    );
  }
  return contentLength;
};

try {
  await verificarPagina();
  const latest = await verificarManifiesto();
  const bytes = await verificarApk(latest);
  const megabytes = (bytes / 1024 / 1024).toFixed(1);
  console.log(`Descarga de Sui ${latest.version} verificada (${megabytes} MB) en ${baseUrl}.`);
} catch (error) {
  console.error(`La descarga pública no está sana: ${error.message}`);
  process.exitCode = 1;
}
