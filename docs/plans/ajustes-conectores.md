# Ajustes clasificados y Conectores

- **Estado:** plan aprobado para implementar, no implementado
- **Tipo:** especificación ejecutable para Codex / agente futuro
- **Alcance:** reordenar Ajustes, mover el espejo de Google a su conector, sacar exportar y el tablero de nube
- **Fuera de alcance:** fusionar al entrar (`MergeData`), conectores nuevos, motor de sync, OAuth

## 1. CONTEXTO

Ajustes hoy mezcla oficios distintos en la misma lista. La persona que entra a cambiar tema o notificaciones se topa con switches de Google, un estado de nube de siete etiquetas y un export JSON que no usa nadie.

Lo que hay que lograr:

- Clasificar la pantalla por oficio.
- Tratar Google Calendar como **el único conector real**.
- El espejo de metas y hábitos vive **dentro** de ese conector, no como switches sueltos en Ajustes.
- «Cuenta y datos» deja de fingir un panel de respaldo. Pasa a ser **Cuenta**: quién sos.
- Exportar mis datos sale de la UI. El JSON por `Share` no le sirve a la gente.
- El nombre visible de la pantalla y de la fila es **Conectores**.

Decisión de producto ya tomada: en esta pasada no se implementa otro proveedor ni se dejan huecos de Outlook o Apple. El contrato `ConnectionProvider` se queda para después; la pantalla no promete lo que no existe.

## 2. DECISIÓN DE UI

Orden de Ajustes, de arriba hacia abajo:

1. **Apariencia** — tema, tamaño de texto, idioma. Igual que hoy.
2. **Preferencias** — notificaciones, y accountability si el flag está prendido.
3. **Engagement** — sólo si `PRODUCT_CONFIG.engagementEnabled`. Sigue siendo su propia sección con `EngagementSettingsSection`. No se aplasta dentro de Preferencias.
4. **Conectores** — una sola fila que abre la pantalla ya existente. Cero switches de espejo acá.
5. **Cuenta** — identidad. Sin tablero de sync.
6. **Privacidad** — cerrar sesión (si hay cuenta registrada) y eliminar. Sin exportar.

La ruta de navegación se queda `Connections`. No renombres el screen en el stack, el param list ni los `navigate('Connections')` de Agenda. Lo que cambia es el texto que ve la persona.

## 3. CONECTORES

Un solo conector: Google Calendar. La tarjeta de hoy se conserva (conectar, actualizar, desconectar, reauth, cola, última fecha, errores).

Cambios:

- Título visible: `Conectores` en el header (`settings.connections`) y en `connections.title`.
- Subtítulo honesto: se conecta Google Calendar cuando hace falta. No menciones Outlook, Apple ni «servicios» en plural como si ya existieran.
- Estado en texto: `Conectado` o `Sin conectar`. Quitar la frase fija `connections.mirrorActive` de la línea de estado: hoy dice que crea metas y hábitos en Google aunque los switches estén apagados.
- **Desconectado:** sólo conectar (o reconectar si `reauthRequired`). Los switches de espejo **no se renderizan**. No van deshabilitados a la vista: si no hay Google, no existen en esta pantalla.
- **Conectado:** debajo de la tarjeta, dos switches que ya existen en el store:
  - `mirrorGoalsEnabled` — espejar metas con fecha
  - `mirrorHabitsEnabled` — espejar hábitos con horario
- Esas preferencias **no se resetean** al desconectar. Al volver a conectar, se muestran con el valor guardado.
- El motor de espejo no se toca. `useMirrorEffects` sigue leyendo el mismo store.

## 4. CUENTA

Se borra el tablero de siete estados (`cloud`, `pending`, `syncing`, `offline`, `error` como ficha, `local`, `localRegistered`).

Qué queda:

- **Sin cuenta (`accountMode === 'local'`):** una línea de que todo vive en este teléfono (`settings.accountLocal` y su descripción) y la fila existente «Protege tus datos» que navega a `Register`.
- **Con cuenta:** verificar correo si aplica, cambiar contraseña si es cuenta password, y la fila de identidad (nombre o correo). Igual que hoy en esas tres filas.
- **Única mención de respaldo:** si el respaldo está activo de verdad (`cloudActive`, la misma condición que ya calcula la pantalla) **y** `syncStatus === 'error'`, una línea quieta con `settings.accountError` y `settings.accountErrorDescription`. No va en los demás estados. No anuncia «en la nube», «pendiente», «sincronizando» ni «sin conexión».

`resolveAccountSyncState` deja de usarse. Borrarlo de `SettingsScreen` si ningún otro archivo lo importa. No lo dejes exportado «por si acaso».

El título de la sección pasa de «Cuenta y datos» a **Cuenta** (`settings.account`).

## 5. QUÉ SALE

- Fila y handler `exportData`.
- Import de `Share` y de `exportAccountability` en `SettingsScreen`.
- Claves `settings.export` y `settings.exportDescription` en ES y EN.
- Switches `settings.mirrorGoals` y `settings.mirrorHabits` dentro de Ajustes. Las claves de copy se reutilizan en Conectores; no se duplican.
- Claves de estado de cuenta que la UI ya no muestra, después de un grep que confirme que nadie más las usa: `accountCloud`, `accountPending`, `accountSyncing`, `accountOffline`, `accountLocalRegistered` y sus `*Description`. Conservar `accountLocal`, `accountError` y sus descripciones.
- `settings.general` si la sección pasa a llamarse Preferencias. Clave nueva `settings.preferences` en ES («Preferencias») y EN («Preferences»).

`exportAccountability` **se queda** en el feature de accountability y en su `public.ts`. Sólo se deja de llamar desde Ajustes.

## 6. FUERA DE ALCANCE

No se implementa aunque sobre tiempo:

- `MergeDataScreen`, copy de `merge.*`, ni el flujo de fusión al entrar o al verificar correo. Ese flujo sigue navegando a `MergeData` como hoy. Se trata en otro ticket.
- Outlook, Apple Calendar, placeholders, «próximamente» o filas apagadas de otros conectores.
- Cambiar `ConnectionProvider`, OAuth, PKCE, tokens, `googleSync`, `calendarAuth`, `useMirrorEffects`, la cola de espejo o los defaults del store (`mirrorGoalsEnabled` default on, `mirrorHabitsEnabled` default off).
- Agenda, onboarding, auth, persistencia, sync v9, Functions, contratos.
- Renombrar la ruta `Connections`, el archivo `ConnectionsScreen.tsx` o el export de `settings/public.ts`.
- Un export «útil» que reemplace al JSON. Se quita; no se rediseña.
- Arreglar el respaldo cloud. Si se siente mentira, se deja de anunciarlo. No se reescribe el sync.

## 7. ARCHIVOS

Tocar:

- `apps/mobile/src/features/settings/screens/SettingsScreen.tsx`
- `apps/mobile/src/features/settings/screens/ConnectionsScreen.tsx`
- `apps/mobile/src/features/settings/screens/__tests__/SettingsScreen.test.tsx`
- `apps/mobile/src/features/settings/screens/__tests__/ConnectionsScreen.test.tsx`
- `apps/mobile/src/shared/i18n/messages/settings.ts`
- `apps/mobile/src/shared/i18n/messages/connections.ts`
- `docs/product/VERSION_FINAL.md` secciones **4.10** y **4.11** nada más, para que no contradigan esta UI. No reescribas el resto del doc.

Leer antes de tocar nada:

- `apps/mobile/src/shared/preferences/useSettingsStore.ts`
- `apps/mobile/src/features/calendar/hooks/useMirrorEffects.ts`
- `apps/mobile/src/application/navigation/AppNavigator.tsx` (el título del header ya usa `settings.connections`)
- `apps/mobile/src/features/calendar/screens/CalendarScreen.tsx` (navega a `Connections`; la ruta se queda)

No tocar: `features/auth/**`, `MergeDataScreen`, `features/calendar/services/**`, `features/connections/types.ts`, `apps/functions/**`, `packages/contracts/**`, `package.json`.

## 8. COPY

ES primero, EN en paralelo. Sin términos internos (outbox, CAS, sync, epoch). Registro neutro con voseo suave, como el resto de `settings.ts`.

Propuesta, ajustable si una frase no cabe en la fila:

| Clave                             | ES                                                | EN                                             |
| --------------------------------- | ------------------------------------------------- | ---------------------------------------------- |
| `settings.connections`            | Conectores                                        | Connectors                                     |
| `settings.connectionsDescription` | Google Calendar                                   | Google Calendar                                |
| `settings.preferences`            | Preferencias                                      | Preferences                                    |
| `settings.account`                | Cuenta                                            | Account                                        |
| `connections.title`               | Conectores                                        | Connectors                                     |
| `connections.subtitle`            | Conectá Google Calendar sólo cuando lo necesités. | Connect Google Calendar only when you need it. |

Los textos de los switches se quedan: «Espejar metas en Google» y «Espejar hábitos con horario», con sus descripciones actuales.

`ScreenIntro` exige título y subtítulo. No cambies ese componente. Header e intro pueden repetir «Conectores»; el subtítulo es el que explica.

## 9. TESTS

`SettingsScreen`:

- No existe `settings.export`. Borrar el test que pulsa exportar y arma el JSON. No lo reescribas contra un botón que ya no está.
- No existen `settings.mirrorGoals` ni `settings.mirrorHabits` en esta pantalla.
- Sí existe la fila `settings.connections` y navega a `Connections`.
- Logout y eliminar siguen cubiertos como hoy.
- Con `syncStatus === 'error'` y la cuenta de prueba ya verificada (el mock actual deja `cloudActive` en verdadero), se ve `settings.accountError`.
- Con `synced`, `pending`, `offline` o `syncing` no se ven `accountCloud`, `accountPending`, `accountOffline` ni `accountSyncing`.
- Borrar los tests de `resolveAccountSyncState` junto con la función.

`ConnectionsScreen`:

- Conectado: se ven los dos switches y siguen llamando `setMirrorGoalsEnabled` / `setMirrorHabitsEnabled`.
- Sin conectar: no se ven esos switches; conectar sigue llamando `connect`.
- Reauth y cola pendiente siguen como los tests actuales.
- Mockear `useSettingsStore` en este archivo de test. Hoy la pantalla no lo usa; al mover los switches, el test no puede depender del store real.

## 10. CRITERIOS DE ACEPTACIÓN

- Ajustes se lee en seis bloques como máximo: Apariencia, Preferencias, Engagement (si el flag), Conectores, Cuenta, Privacidad.
- En Ajustes no hay switches de Google ni fila de exportar.
- Con Google desconectado, Conectores no muestra espejo.
- Con Google conectado, el espejo se prende y se apaga ahí, y el store que ya consume `useMirrorEffects` es el mismo.
- Cuenta no anuncia éxito, pendiente ni offline de la nube. Sólo la línea de error cuando el respaldo activo falló.
- Ruta `Connections` intacta. Agenda sigue abriendo esa pantalla.
- ES y EN de toda clave nueva o cambiada.
- Cero dependencias nuevas.
- Tests del área en verde.

Verificación: tests de `settings` y, si el entorno lo permite, `npm run check`. `npm run check` termina en `test:rules`, que pide Java y el emulador de Firestore. Si eso falla por entorno, no se «arregla» el emulador: se reporta y se deja constancia de qué sí corrió (lint, typecheck, tests de settings).

## 11. ROLLBACK

Es un cambio de composición y copy. Revertir el diff de los archivos de la sección 7 devuelve Ajustes y Conectores al estado anterior. No hay migración ni flag: las prefs de espejo siguen en `@sui/settings-v1` con la misma forma.
