# Spike de scheduling Android/iOS/Web — Accountability

- **Estado:** gate de Fase 0 ejecutado y cumplido.
- **Fecha:** 21 de octubre de 2026.
- **Fuentes:** [plan de Accountability §7 y §10](ACCOUNTABILITY_PLAN.md) (Fase 0 y
  Fase 2), [ADR-0008](../decisions/0008-accountability-follow-up.md) y el código
  vigente de `apps/mobile/src/features/accountability/`.

## Objetivo

Cerrar los límites de programación de notificaciones locales de Expo en los
tres destinos (Android/iOS/Web) sobre los que el MVP de seguimiento apoya su
crítica: _programar, cancelar y reconciliar_ sin duplicar, sin perder alertas
por límites del sistema y sin bloquear la UI por un fallo del SDK.

## Matriz de capacidades verificada contra código

Capacidades verificadas en `accountabilityScheduler.ts`,
`shared/infrastructure/notifications.ts` y `notificationPlan.ts`:

| Capacidad                                         | Android                                                | iOS                                                       | Web                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Programación local (trigger fecha/diario)         | ✅                                                     | ✅                                                        | ❌ (`expo-notifications` no soporta programar en web; el SDK lanza y el caller falla silencioso)                 |
| Consultar permiso sin prompt                      | ✅                                                     | ✅                                                        | ⚠️ El permiso del navegador puede llegar `granted`, pero la programación igual falla: en la práctica no notifica |
| Canal por nivel (informativo/seguimiento/crítico) | ✅ `sui-informativo`, `sui-seguimiento`, `sui-critico` | N/A: iOS no canaliza y el nivel mapea a presentación      | ❌                                                                                                               |
| Idempotencia (re-programar reemplaza)             | ✅ identificador estable derivado del ciclo            | ✅                                                        | N/A                                                                                                              |
| Cancelación por edición/completado/eliminación    | ✅                                                     | ✅                                                        | ✅ (no-op seguro)                                                                                                |
| Reconciliación arranque/foreground                | ✅ (`TabNavigator` + `AppState`)                       | ✅                                                        | ✅                                                                                                               |
| Errores del SDK no bloquean la app                | ✅ `runNotificationTask` + `catch` por alerta          | ✅                                                        | ✅                                                                                                               |
| Quiet hours y días de descanso                    | ✅ reglas puras probadas                               | ✅                                                        | ✅                                                                                                               |
| Límite del sistema de colas                       | ~500 pendientes: lejos del peor caso                   | ~64 pendientes: **riesgo real, blindado en esta corrida** | N/A                                                                                                              |

El peor caso con los valores actuales del plan es **~43 alertas** (horizonte de
7 días × cap diario de 6 + un digest), holgadamente debajo del límite de iOS.
El problema aparecía si el horizonte se estiraba por configuración: el plan no
tenía techo de rango total y el excedente se perdería sin explicarlo. Se corrigió.

## Cambios de hardening (esta corrida)

En `apps/mobile/src/features/accountability/model/notificationPlan.ts`:

1. **Techo absoluto `MAX_SCHEDULED_ALERTS = 60`:** aplicación después del cap
   por día, conservando las alertas más cercanas (el orden ya es cronológico
   por día y hora, con desempate determinista por identificador). Aun estirando
   `horizonDays`, una corrida nunca puede exceder el límite que iOS descartaría.
2. **Guard contra cap corrupto:** si `maxNotificationsPerDay` llega corrupto
   (migración futura, JSON manual), el plan retoma el default de producto en
   vez de degenerar en un cap `NaN` que inhabilitaría el filtro del día. Un cap
   negativo se interpreta como _no notificar hoy_, opción conservadora.

Pruebas en `__tests__/notificationPlan.test.ts`: el cap corrupto no abre la
puerta, el techo absoluto con horizonte 21 días, y el orden cronológico intacto
tras el recorte.

## Decisión sobre Web para el MVP

Local-only por diseño del MVP (plan §Fase 5 pospuesta hasta datos de uso).
En web el check-in host y los ciclos siguen operando en-app (la reconciliación
los abre sin depender de notificaciones); única pérdida aceptada y documentada:
avisos de pantalla bloqueada en la superficie web. Con PRD §2 móvil como
destino principal y respaldo web, el MVP no activa seguimiento con avisos en
navegador.

## Cómo validar en dispositivo (checklist de staging)

1. `EXPO_PUBLIC_ACCOUNTABILITY_ENABLED=true` en `.env` y permiso concedido;
   crear compromiso diario 19:00 desde una Meta.
2. Re-programar la misma hora dos veces: los identificadores derivan del ciclo
   (`sui-accountability:{ciclo}:{etapa}`), así que no debe duplicarse ningún
   aviso; es la promesa de idempotencia del plan §7.2.
3. Editar la hora de la Meta: el aviso previo cambia y el viejo desaparece.
4. Completar la acción: avisos del ciclo cancelados; `reconcile` no los repone.
5. Borrar la Meta con seguimiento activo: reconciliación limpiarlo sin crash.
6. Modo avión + abrir app: la app sigue, sin toasts de error; los avisos
   programados visibles en Android deben quedar bajo el cap diario (≤ 6).
7. Cambiar idioma ES/EN: los textos nuevos entran al programar en adelante; un
   aviso ya programado conserva su copy hasta la reconciliación de foreground,
   que lo re-escribe — nunca un ciclo mezcla idiomas (gate de Fase 2).
