# Reglas para agentes de IA — Sui

Antes de tocar código, consultá solo cuando aplique:

- [Guía del desarrollador](docs/reference/developer-guide.md): comandos, convenciones y criterios de PR.
- [Índice de documentación](docs/README.md) y [seguridad](docs/explanation/seguridad.md).

## Idioma (obligatorio)

Todo texto nuevo del repo va en **español neutro con voseo y giros nica suaves** (_acá_, _fijate que_, _en vez de_, _dale_, _ahorita_), **cero vulgaridad/insultos/albures**:

- **Commits**: prefijo/scope en inglés, asunto y cuerpo en español (`fix(chat): añade cupo por IP`). Seguí el tono de `git log`.
- **Comentarios/docblocks/TODOs y docs**: en español, explicando el _por qué_ y premisas, no el _qué_ obvio.
- **No traducir**: identificadores, tipos, archivos, librerías/APIs, configs ni textos de UI final (usan el sistema i18n ES/EN). Ejemplos: [idioma](docs/reference/developer-guide.md#idioma).

## Verificación antes de cerrar cambios

- Siempre ejecutá `npm run check`.
- Si tocás Cloud Functions (`apps/functions`), ejecutá además `npm run functions:build`.
- Nunca commiteés secretos ni artefactos generados. Estado entre sesiones (bajo demanda): `MEMORY.md`.
