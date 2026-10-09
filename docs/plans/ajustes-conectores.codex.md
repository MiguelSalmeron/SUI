# Prompt para Codex — Ajustes clasificados y Conectores

Pegá este texto como instrucción. La especificación manda sobre este prompt si algo se contradice.

---

Implementá el plan `docs/plans/ajustes-conectores.md` en este repo (Sui). Leelo completo antes de mirar código, y volvé a leer las secciones 6 y 7 antes de editar. No implementes nada que el plan marque fuera de alcance.

## Qué tenés que lograr

Reordenar Ajustes y mover el espejo de Google a la pantalla de Conectores.

Orden visible de Ajustes:

1. Apariencia (igual que hoy).
2. Preferencias: notificaciones, y accountability si el flag está prendido.
3. Engagement, sólo si `PRODUCT_CONFIG.engagementEnabled`, con `EngagementSettingsSection` como sección propia.
4. Conectores: una fila, sin switches, que navega a la ruta existente `Connections`.
5. Cuenta: identidad, sin tablero de sync.
6. Privacidad: cerrar sesión si hay cuenta registrada, y eliminar. Sin exportar.

Conectores muestra un solo conector real, Google Calendar:

- Desconectado o en reauth: conectar o reconectar. Los switches de espejo no se renderizan.
- Conectado: los switches `mirrorGoalsEnabled` y `mirrorHabitsEnabled` viven ahí, ligados al mismo `useSettingsStore`. No se resetean al desconectar.
- Quitar de la línea de estado el texto fijo `connections.mirrorActive`.

Cuenta:

- Local: línea `settings.accountLocal` + fila «Protege tus datos» hacia `Register`.
- Registrada: verificar correo, cambiar contraseña y fila de identidad, como hoy.
- Única línea de respaldo: `settings.accountError` cuando `cloudActive` (la condición que la pantalla ya calcula) y `syncStatus === 'error'`. No mostrar nube, pendiente, sincronizando ni sin conexión.

Sacar de la UI el export JSON (`exportData`, `Share`, el import de `exportAccountability` en Ajustes, las claves `settings.export*`). No borres `exportAccountability` del feature de accountability.

Borrar `resolveAccountSyncState` si ya nadie lo importa. Borrar las claves i18n de estados de cuenta que dejen de usarse, después de grep. Título de sección: «Cuenta», no «Cuenta y datos». Nombre visible: «Conectores» en ES y «Connectors» en EN, header e intro. La ruta de navegación sigue llamándose `Connections`.

## No toques

`MergeDataScreen` y el flujo de fusión. Auth. `features/calendar/services/**`. `useMirrorEffects`. `features/connections/types.ts`. OAuth, tokens, contratos, Functions, `package.json`. No agregues Outlook, Apple, placeholders ni «próximamente». No renombres la ruta, el archivo `ConnectionsScreen.tsx` ni el export en `settings/public.ts`. No hagas commit ni push.

## Archivos

Los de la sección 7 del plan. Además, actualizá sólo las secciones 4.10 y 4.11 de `docs/product/VERSION_FINAL.md` para que describan esta UI.

Antes de editar, leé `SettingsScreen.tsx`, `ConnectionsScreen.tsx`, sus tests, `useSettingsStore.ts`, `messages/settings.ts`, `messages/connections.ts` y el header de `Connections` en `AppNavigator.tsx`.

## Hechos que condicionan el cambio

- Los switches ya persisten en `useSettingsStore` (`@sui/settings-v1`). Defaults: metas on, hábitos off. No cambies la forma persistida.
- `useMirrorEffects` ya lee ese store. Si movés los switches de pantalla y dejás el store igual, el espejo sigue funcionando.
- `AppNavigator` titula la ruta con `t('settings.connections')`. Cambiar el string alcanza para el header.
- `CalendarScreen` hace `navigate('Connections')`. Esa ruta no se renombra.
- `ScreenIntro` exige `title` y `subtitle`. No cambies ese componente.
- Los tests de Ajustes hoy cubren export JSON, logout, borrado y los siete estados de `resolveAccountSyncState`. El de export se borra. Los de la función también, junto con la función. Logout y borrado se quedan.
- `ConnectionsScreen.test.tsx` no mockea `useSettingsStore`. Al mover los switches, agregá ese mock.
- El mock de intro en el test de Ajustes expone `resetIntro`, y la pantalla llama `resetIntroAndSeeds`. No lo «arregles» salvo que tu cambio lo rompa.
- Comentarios y docs en español, sin vulgaridad. Identificadores, rutas y claves i18n no se traducen. Toda clave nueva o cambiada va en ES y EN.

## Definición de listo

- Ajustes no muestra espejo de Google ni «Exportar mis datos».
- Con Google desconectado, Conectores no muestra switches. Conectado, sí, y llaman a los setters del store.
- Cuenta no anuncia éxito ni pendiente de la nube. Sí anuncia el error de respaldo en el único caso de arriba.
- Tests de `SettingsScreen` y `ConnectionsScreen` en verde, actualizados a esta UI.
- `docs/product/VERSION_FINAL.md` 4.10 y 4.11 coinciden con la pantalla.
- Cero dependencias nuevas.

## Verificación

Corré los tests de settings. Si podés, `npm run check`. Ese script termina en `test:rules` y pide Java más el emulador de Firestore. Si falla por el entorno, no lo arregles: reportá qué sí corrió (lint, typecheck, tests del área).

Al terminar, devolvé: archivos tocados, decisiones de copy si te apartaste de la tabla del plan, y el resultado de los tests. No abras un PR.
