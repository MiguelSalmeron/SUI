import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const functionsRoot = join(root, '..');
const contractsDist = join(functionsRoot, '..', '..', 'packages', 'contracts', 'dist');
const libRoot = join(functionsRoot, 'lib');
const productivity = join(libRoot, 'productivity');
const vendored = join(productivity, 'contracts');
const validation = join(productivity, 'validation.js');

/**
 * El deploy de Functions no resuelve el workspace `@sui/contracts`, así que su
 * runtime se copia dentro de `lib`. El paquete tiene un módulo por dominio: se
 * copia el dist completo y los `require('./...')` relativos siguen resolviendo
 * dentro de la carpeta.
 */
await rm(join(productivity, 'contracts.js'), { force: true });
await rm(vendored, { recursive: true, force: true });
await mkdir(vendored, { recursive: true });

for (const entry of await readdir(contractsDist)) {
  if (!entry.endsWith('.js')) continue;
  await copyFile(join(contractsDist, entry), join(vendored, entry));
}

// Acá se reescriben todos los `require("@sui/contracts")` del compilado hacia
// la copia vendoreada: antes sólo se cubría `validation.js` y el resto
// (`profile/updateIdentity.js`, etc.) tumbaba el arranque en Cloud Run.
async function* archivosJs(carpeta) {
  for (const entry of await readdir(carpeta, { withFileTypes: true })) {
    const ruta = join(carpeta, entry.name);
    if (entry.isDirectory()) {
      if (ruta === vendored) continue;
      yield* archivosJs(ruta);
    } else if (entry.name.endsWith('.js')) {
      yield ruta;
    }
  }
}

let reescritos = 0;
for await (const archivo of archivosJs(libRoot)) {
  const contenido = await readFile(archivo, 'utf8');
  if (!contenido.includes('require("@sui/contracts")')) continue;
  let relativo = relative(dirname(archivo), vendored).split(sep).join('/');
  if (!relativo.startsWith('.')) relativo = `./${relativo}`;
  const reescrito = contenido.split('require("@sui/contracts")').join(`require("${relativo}")`);
  await writeFile(archivo, reescrito, 'utf8');
  reescritos += 1;
}

const salidaValidacion = await readFile(validation, 'utf8');
if (salidaValidacion.includes('require("@sui/contracts")') || reescritos === 0) {
  throw new Error('contracts-runtime-import-not-found');
}
