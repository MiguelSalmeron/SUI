# Publicar el APK de Sui

## Qué resuelve esto

Sui se distribuye como APK descargable desde
`https://xsui.web.app/app/descargas/apk`. No hace falta subir el archivo a mano:
cada push a `main` dispara el workflow **Release APK**, que construye el APK de
producción en EAS, lo deja en `dist/descargas/sui.apk` y despliega Hosting con
la página y el binario en la misma pasada.

## Cómo está armado

| Pieza                  | Ubicación                                 | Qué hace                                                                                           |
| ---------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Póster de descarga     | `apps/mobile/web/descargas-apk.html`      | Plantilla HTML sin dependencias. Réplica la pieza de difusión: azul Sui, isologo, titular y botón. |
| Generador              | `scripts/prepare-apk-download.mjs`        | Copia la plantilla a `dist/descargas/apk/index.html` e inyecta el botón y los metadatos del APK.   |
| Descarga del artefacto | `scripts/download-eas-apk.mjs`            | Toma el `build.json` de `eas build --json` y deja el APK en `dist/descargas/sui.apk`.              |
| Publicación            | `.github/workflows/release-apk.yml`       | Export web → build en EAS → descarga → deploy de Hosting.                                          |
| Perfil EAS             | `apps/mobile/eas.json` → `production-apk` | Extiende `production` y fuerza `buildType: apk`.                                                   |
| Rutas y cabeceras      | `firebase.json`                           | Sirve la página en `/app/descargas/apk` y el APK como adjunto.                                     |

La página es HTML plano a propósito. No depende del bundle de Expo ni de la app
nativa, así que se puede publicar aunque `expo export` no haya corrido, y pesa lo
mismo que un archivo estático más.

## Por qué el rewrite va antes de `/app/**`

La SPA de Expo se publica en `/app/` y Firebase la sirve con un catch-all:

```json
{ "source": "/app/**", "destination": "/app/index.html" }
```

Ese `**` también se comería `/app/descargas/apk`. Por eso la ruta de la página
tiene su propia regla **por encima** del catch-all en `firebase.json`. Si agregás
otra página bajo `/app/`, repetí el patrón: una regla específica antes de
`/app/**`.

## Orden de los pasos

`expo export` limpia `dist/` completo. Si el APK se descargara antes, se
borraría. El orden correcto es:

1. `npm run export:web` — exporta la SPA y deja la página con el botón deshabilitado.
2. `eas build --platform android --profile production-apk --wait --json`.
3. `node scripts/download-eas-apk.mjs apps/mobile/build.json` — deja el APK en `dist/`.
4. `node scripts/prepare-apk-download.mjs` — segunda pasada: ahora sí inyecta el botón real.
5. `firebase deploy --only hosting`.

## El botón y sus estados

La página tiene dos estados, y el segundo existe a propósito:

- **Con APK**: botón que enlaza a `/descargas/sui.apk`, más versión, `versionCode`,
  tamaño, fecha de publicación y los primeros 12 caracteres del sha256.
- **Sin APK**: el mismo puerto visual pero como `<span aria-disabled="true">`,
  no un enlace. Un `<a>` a un archivo inexistente le da al usuario un 404 con
  Aspecto de botón activo; eso se lee como producto roto.

Si el APK está en `dist/` pero `app.json` no declara `expo.version`, el script
avisa por consola y publica el botón deshabilitado: sin número de versión el
instalador no puede reemplazar una build anterior con otra.

## Configuración del repositorio

Dos secretos en GitHub, ambos en **Settings → Secrets and variables → Actions**:

| Secreto                    | Para qué                                                                        |
| -------------------------- | ------------------------------------------------------------------------------- |
| `EXPO_TOKEN`               | Token de EAS para disparar el build.                                            |
| `FIREBASE_SERVICE_ACCOUNT` | JSON de una cuenta de servicio con rol de despliegue de Hosting en `xsui-nica`. |

Además, el ambiente `production` de EAS tiene que tener cargadas todas las
variables `EXPO_PUBLIC_*`. El perfil hereda `environment: production` de
`production`, así que el build corre `check-production-config.mjs` con las
variables reales y falla si falta alguna.

## Verificación local

```bash
npm run export:web                       # deja la página sin APK
node scripts/prepare-apk-download.mjs   # confirma el estado deshabilitado

# Con APK de prueba en su sitio
mkdir -p apps/mobile/dist/descargas
cp /ruta/a/un.apk apps/mobile/dist/descargas/sui.apk
node scripts/prepare-apk-download.mjs   # inyecta el botón real
```

Para verlo en el navegador:

```bash
python3 -m http.server 8765 --directory apps/mobile/dist
```

## Cosas que conviene saber

- **Cada push a `main` gasta cuota de EAS.** El workflow filtra por `paths`, así
  que un push que sólo toca `docs/` no dispara build. Un push a `apps/mobile/`
  sí lo hace, aunque sea un texto.
- **El APK va firmado con producción.** El perfil `production-apk` hereda las
  credenciales de release, así que la app que instala un usuario final es la
  misma que se probó. Para una build de pruebas usá `staging`.
- **Play Store sigue su propio camino.** Este flujo es para distribución directa
  de APK. El bundle `.aab` que sube Google Play lo genera el perfil `production`
  con `eas submit`, sin cambios en este workflow.
- **Cache del CDN.** El APK y la página llevan `max-age=0,must-revalidate` en
  `firebase.json`. Sin eso, un usuario podría estar descargando la versión
  anterior varios minutos después del deploy.

## Release 1.1.0

El perfil `production-apk` activa `EXPO_PUBLIC_CHAT_PLAN_PROPOSALS_ENABLED`: Chat
propone pasos editables, guarda metas tras confirmar y abre enfoque vinculado.
La versión Android requiere un APK nuevo; un deploy de Firebase no actualiza la
app instalada. EAS incrementa el `versionCode` remoto en cada intento de build.

`SENTRY_DISABLE_AUTO_UPLOAD=true` evita que la compilación dependa de una
organización Sentry todavía sin configurar. La captura de errores sigue activa,
pero los mapas de código no se suben automáticamente.
