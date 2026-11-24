# Plan maestro de mejoras de UX/UI y Producto — Sui

- **Estado:** catálogo de ideas + solidificación del bloque UX/UI listo para implementar.
- **Creado:** 21 de octubre de 2026.
- **Fuentes canónicas que respeta:** [PRD](PRD.md), [Sistema de diseño](DESIGN_SYSTEM.md), [Rediseño visual](REDISENO_VISUAL.md) y [Chat vivo](CHAT_VIVO.md).

Este documento reúne todas las propuestas de mejora para **Sui** divididas en tres bloques (UX/UI, Producto conectado y Acompañamiento con calma), seguido por la **solidificación técnica y visual del Bloque 1 (UX/UI)** verificada línea por línea contra el código actual.

---

## Parte I — Catálogo completo de ideas

### Bloque 1: UX / UI y Diseño Visual ("Atardecer en el lago" completo)

Ahorita mismo hay una asimetría entre las superficies que ya recibieron el rediseño "Atardecer en el lago" (`OverviewScreen`, `TodayPlanCard`, `PomodoroCard`, `PomodoroScreen`, `TabNavigator`, `SettingsScreen`, `ConnectionsScreen`) y las que quedaron con el estilo plano anterior (`GoalsScreen`, `HabitsScreen`, `CalendarScreen`, `SummaryScreen`).

1. **Extender las capas flotantes a Metas, Hábitos, Agenda y Progreso**
   - Pasar las tarjetas de trabajo (`goalCard`, `habitCard`, `summaryCard`, `calendarCard`, `dayRow`, `LevelCard`, `WeeklyChart`, `StatBox`, `insightCard`) al lenguaje de superficie flotante: `borderRadius: radius.xl` (o `radius.lg` en filas compactas), `...elevation.soft` en claro y borde `StyleSheet.hairlineWidth` con `outlineVariant` en oscuro, quitando el `borderWidth: 1` duro en modo claro.
   - Alinear la tipografía de porcentajes destacados en Hábitos (`percentText`) y Progreso (`todayRate`) con `type.brandDisplaySm`, igual que `progressPercent` en Inicio.
   - Capitalizar sólo la primera letra de los encabezados de fecha en `CalendarScreen` (`monthTitle`, `detailTitle`) en vez de usar `textTransform: 'capitalize'`, que en español mete mayúscula en `"De"` (`"Octubre De 2026"`).

2. **Reemplazar los `Alert.alert` del menú `⋯` por un `ActionSheet` + `ConfirmModal` propios de Sui**
   - En `GoalsScreen.tsx` (`openActions`, `confirmRemove`) y `HabitsScreen.tsx` (`openActions`, `confirmRemove`), tocar el botón `⋯` abre un `Alert.alert` nativo del sistema operativo. Además, en web `Alert.alert` es un no-op en `react-native-web`.
   - Crear `ActionSheet.tsx` en `shared/ui/` siguiendo exactamente el patrón accesible de `SelectionModal.tsx` y usar el `ConfirmModal.tsx` existente para confirmar eliminaciones destructivas.

3. **Micro-interacción y feedback táctil coherente al completar**
   - En `HabitsScreen.tsx`, completar un hábito (`checkButton`) ni siquiera dispara `Haptics.impactAsync(Light)`, a diferencia de `OverviewScreen.tsx`. En `GoalsScreen.tsx`, marcar un hito tampoco da respuesta táctil.
   - Unificar el toque de completado en `HabitsScreen` y `GoalsScreen` con `Haptics.impactAsync(Light)` (con `.catch(() => undefined)`) y transición limpia, respetando siempre `useReduceMotion`.

4. **Integración visual de `PlanningPanel` con la estética de Inicio y Agenda**
   - `PlanningPanel.tsx` hoy renderiza controles planos sin tarjeta contenedora (`paddingVertical: SPACING.md`, `borderBottomWidth: hairlineWidth`), por lo que cuando `adaptivePlanningEnabled` se activa en Inicio o Agenda, se ve como un bloque técnico desconectado del lenguaje "Atardecer en el lago".
   - Envolver `PlanningPanel` en una tarjeta flotante (`surface`, `radius.xl`, `elevation.soft` en claro y hairline en oscuro) con chips tipo cápsula y jerarquía clara, y mantener `TodayPlanCard` en Inicio alimentada por los bloques programados cuando hay plan activo.

---

### Bloque 2: Producto y Flujos Conectados

1. **Del Chat a la acción en un toque (Corte 3 de `CHAT_VIVO.md`)**
   - Permitir que debajo de la última respuesta de Sui aparezcan chips de acción rápida (`+ Crear meta`, `+ Crear hábito`) que abran confirmación previa antes de llamar a `addGoal` o `addHabit` de `useProductivityStore` (en `shared/domain/productivity/public`, sin cruzar imports entre `features/`).
   - Añadir píldora transparente en el Chat (_"Tomo en cuenta tus metas"_) con opción de apagar el envío de contexto de productividad en esa conversación.

2. **Atajo directo "Enfocar en esto" desde Metas, Hitos y Hábitos**
   - Añadir la acción **"Enfocar · X min"** en el `ActionSheet` de cada Meta y Hábito (y como botón directo al expandir hitos de una meta), llamando a `usePomodoroStore.getState().setFocusTarget(...)` y navegando a `Pomodoro`.

3. **Vínculo bidireccional visible Hábito ↔ Meta**
   - Hoy `HabitsScreen` muestra `"Impulsa: {meta}"`, pero `GoalsScreen` no muestra qué hábitos sostienen cada meta.
   - Al expandir una tarjeta en `GoalsScreen`, mostrar los hábitos vinculados a esa meta (con su estado de hoy y su racha) y un atajo para vincular o crear un hábito que la impulse.

---

### Bloque 3: Acompañamiento y Retención con Calma

1. **Rescatar y conectar el "Ritual de cierre nocturno" (`NightlyReportModal`)**
   - `NightlyReportModal.tsx` está huérfano en `features/home/components/`. Conectarlo al recordatorio de las 21:30 o como tarjeta serena al final del día para reconocer lo avanzado, marcar lo que se hizo fuera del teléfono y reprogramar pendientes a mañana sin culpa.

2. **Modo "Día difícil / Sólo lo esencial por hoy"**
   - Permitir activar con un toque en Inicio un recorte amable del día: baja el bloque de foco a 10–15 minutos y deja una sola micro-acción protagonista en `TodayPlanCard`, ocultando el resto de la lista por hoy sin borrar fechas ni castigar la racha.

3. **Tarjetas de autoconocimiento en `SummaryScreen` (Progreso)**
   - Sumar en Progreso dos lecturas prácticas basadas en datos locales reales: horario en que más completás pasos y balance de metas (detectar metas activas sin hitos ni hábitos asociados para dividirlas a tiempo).

---

## Parte II — Solidificación de las mejoras de UI/UX (Bloque 1)

Verificado contra el código el 21 de octubre de 2026. Esta especificación congela qué se toca, cómo se ve y qué guardas deben respetarse antes de escribir código.

### 1. Diagnóstico exacto en código

1. **`OverviewScreen.tsx` (líneas 493 y 622):**
   - `progressCard` ya usa `radius.xl`, `...elevation.soft` y `borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0`.
   - Pero `timelineRow` (línea 622, las filas de la agenda de hoy) y `firstRunCard` (línea 493) siguen con `borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: radius.lg` plano.
2. **`GoalsScreen.tsx` (líneas 130, 455, 515):**
   - `summaryCard` (línea 455) y `goalCard` (línea 515) usan `borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: radius.lg` sin `elevation.soft`.
   - `openActions` (línea 130) y `confirmRemove` (línea 116) usan `Alert.alert` nativo.
   - `toggleMilestone` (línea 337) no dispara haptic ligero al marcar un hito.
3. **`HabitsScreen.tsx` (líneas 107, 121, 233, 373, 466):**
   - `habitCard` (línea 466) usa `borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: radius.lg` sin `elevation.soft`.
   - `todayCard` (línea 373) usa `percentText: { ...type.labelLg }` dentro de un círculo en vez de la tipografía expresiva `type.brandDisplaySm` de Inicio, y la barra `progressFill` usa `colors.flame` sobre `secondaryContainer` en lugar de `colors.secondary` como la barra de progreso de Inicio.
   - `checkButton` (línea 233) llama a `toggleHabit(habit.id)` sin `Haptics.impactAsync(Light)`.
   - `openActions` (línea 121) y `confirmRemove` (línea 107) usan `Alert.alert`.
4. **`CalendarScreen.tsx` (líneas 209, 323, 510, 605, 639):**
   - `calendarCard` (línea 510), `ghostRow` (línea 605) y `dayRow` (línea 639) usan `borderWidth: 1, borderColor: colors.outlineVariant` sin `elevation.soft`.
   - `monthTitle` (línea 534) y `detailTitle` (línea 586) tienen `textTransform: 'capitalize'`, lo que produce `"Octubre De 2026"` o `"Miércoles, 21 De Octubre"`, el mismo bug visual que se corrigió en `OverviewScreen.tsx:239`.
5. **`SummaryScreen.tsx` + `LevelCard.tsx` + `WeeklyChart.tsx` + `AchievementGrid.tsx`:**
   - `LevelCard` (`borderRadius: 18, borderWidth: 1`), `insightCard` (`borderRadius: 16, borderWidth: 1`), `WeeklyChart` (`borderRadius: 16, borderWidth: 1`), `StatBox` (`borderRadius: 16, borderWidth: 1`) y `AchievementGrid` (`borderRadius: 18, borderWidth: 1`) tienen radios numéricos literales (`16`, `18`) y bordes de `1px` en vez de usar `radius.xl` / `radius.lg` y `elevation.soft`.
   - `SummaryScreen.tsx:189` no aplica `maxWidth: SCREEN_MAX_CONTENT_WIDTH` ni `alignSelf: 'center'` en `content`, rompiendo la regla §14 del sistema de diseño en tablet/web.
6. **`PlanningPanel.tsx` (líneas 22–55):**
   - Usa estilos inline planos sin superficie flotante, botones cuadrados (`radius.md`) e inputs con borde duro.

---

### 2. Decisiones congeladas de diseño para el Bloque 1

1. **Regla de superficie flotante ("Atardecer en el lago"):**
   - Toda tarjeta blanca (`colors.surface`) en `OverviewScreen`, `GoalsScreen`, `HabitsScreen`, `CalendarScreen` y `SummaryScreen` lleva:
     ```ts
     backgroundColor: colors.surface,
     borderRadius: radius.xl, // o radius.lg en filas compactas de agenda
     ...elevation.soft,
     borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0,
     borderColor: colors.outlineVariant,
     ```
   - Cero colores hexadecimales literales fuera de `shared/theme/`.
   - Cero `fontSize`, `lineHeight`, `fontWeight` o `fontFamily` literales.
2. **Componente compartido `ActionSheet` (`apps/mobile/src/shared/ui/ActionSheet.tsx`):**
   - Sigue la misma anatomía y manejo de foco accesible (`AccessibilityInfo.setAccessibilityFocus`) que `SelectionModal.tsx`.
   - Recibe `visible`, `title`, `subtitle?`, `actions: ActionSheetItem[]` (`{ key, label, icon?, destructive?, disabled?, onPress }`), `cancelLabel` y `onClose`.
   - Cada fila tiene `minHeight: 52`, `accessibilityRole="button"`, ícono opcional a la izquierda en cápsula suave (`primaryContainer` o `errorContainer` si es `destructive`) y feedback háptico ligero al elegir.
   - Reemplaza el `Alert.alert` de `openActions` en `GoalsScreen` y `HabitsScreen`.
   - La eliminación de Meta o Hábito reemplaza su `Alert.alert` por `ConfirmModal` (`destructive={true}`), garantizando que funcione igual en Android, iOS y Web.
3. **Capitalización de fechas en español:**
   - Helper puro o capitalización del primer carácter (`text.charAt(0).toLocaleUpperCase() + text.slice(1)`) en `CalendarScreen` para `monthTitle` y `detailTitle`, eliminando `textTransform: 'capitalize'`.
4. **Haptics y respuesta al completar:**
   - En `HabitsScreen` (al tocar el checkbox de un hábito) y en `GoalsScreen` (al tocar un hito o completar meta), disparar `void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)`.

---

### 3. Plan de ejecución en 3 cortes (Bloque 1: UI/UX)

#### Corte UI-1: `ActionSheet` + Metas y Hábitos en lenguaje "Atardecer"

- **Archivos a crear/tocar:**
  1. `apps/mobile/src/shared/ui/ActionSheet.tsx` (nuevo) y su test `apps/mobile/src/shared/ui/__tests__/ActionSheet.test.tsx`.
  2. `apps/mobile/src/features/goals/screens/GoalsScreen.tsx`:
     - Tarjetas `summaryCard` y `goalCard` con `radius.xl`, `...elevation.soft` y hairline sólo en oscuro.
     - Filtros `Activas / Completadas` tipo cápsula (`radius.full`).
     - Reemplazar `Alert.alert` de `openActions` por `ActionSheet` y el de `confirmRemove` por `ConfirmModal`.
     - Haptic ligero al marcar/desmarcar hitos.
  3. `apps/mobile/src/features/habits/screens/HabitsScreen.tsx`:
     - `habitCard` con `radius.xl`, `...elevation.soft` y hairline sólo en oscuro.
     - `todayCard` con porcentaje en `type.brandDisplaySm`, filtros en cápsula (`radius.full`) y haptic ligero en `checkButton`.
     - Reemplazar `Alert.alert` de `openActions` por `ActionSheet` y el de `confirmRemove` por `ConfirmModal`.
- **Criterio de aceptación:** Todos los tests existentes de `GoalsScreen` y `HabitsScreen` actualizados/en verde, cero `Alert.alert` para el menú de acciones o borrar, y `npm run check` limpio.

#### Corte UI-2: Agenda (`CalendarScreen`), filas de `OverviewScreen` y `PlanningPanel`

- **Archivos a tocar:**
  1. `apps/mobile/src/features/calendar/screens/CalendarScreen.tsx`:
     - `calendarCard`, `dayRow` y `ghostRow` con `...elevation.soft` y hairline sólo en oscuro.
     - Quitar `textTransform: 'capitalize'` de `monthTitle` y `detailTitle`; capitalizar sólo la primera letra en código.
  2. `apps/mobile/src/features/home/screens/OverviewScreen.tsx`:
     - `timelineRow` y `firstRunCard` con `...elevation.soft` y hairline sólo en oscuro, alineados con `progressCard`.
  3. `apps/mobile/src/features/planning/components/PlanningPanel.tsx`:
     - Envolver el panel en una tarjeta flotante (`colors.surface`, `radius.xl`, `...elevation.soft`, hairline en oscuro), con botones cápsula (`radius.full`) para que armonice con Inicio y Agenda.
- **Criterio de aceptación:** `CalendarScreen.test.tsx`, `OverviewScreen.test.tsx` y los tests de `planning` pasan en verde; las fechas en español dicen `"Octubre de 2026"` y no `"Octubre De 2026"`.

#### Corte UI-3: Pantalla de Progreso (`SummaryScreen` y sus componentes)

- **Archivos a tocar:**
  1. `apps/mobile/src/features/home/screens/SummaryScreen.tsx`:
     - Añadir `maxWidth: SCREEN_MAX_CONTENT_WIDTH`, `width: '100%'` y `alignSelf: 'center'` al contenedor.
     - `insightCard`, `todayCard` y `StatBox` usando tokens `radius.xl` / `radius.lg`, `...elevation.soft` y `type.brandDisplaySm` en `todayRate`.
  2. `apps/mobile/src/features/home/components/LevelCard.tsx`:
     - Usar `radius.xl`, `...elevation.soft`, hairline en oscuro y consultar `useReduceMotion` para la barra animada de nivel.
  3. `apps/mobile/src/features/home/components/WeeklyChart.tsx` y `AchievementGrid.tsx`:
     - Reemplazar radios numéricos (`16`, `18`) por `radius.xl` / `radius.lg` y bordes de `1px` por `elevation.soft` + hairline en oscuro.
- **Criterio de aceptación:** `npm run check` en verde, ancho máximo de 560 dp respetado en tablet/web y `useReduceMotion` respetado en `LevelCard`.

---

## Parte III — Segunda tanda: ejecución registrada y catálogo pendiente

Añadida el 21 de octubre de 2026. Respeta PRD, sistema de diseño y los ADR
vigentes; nada de esto modifica productividad v9 ni sync de Firebase.

### Ejecutado (mismo día)

1. **Spike de scheduling Android/iOS/Web (Accountability) — hecho.**
   Matriz de capacidades y conclusiones:
   [ACCOUNTABILITY_SPIKE.md](ACCOUNTABILITY_SPIKE.md). Blindaje en código:
   techo absoluto `MAX_SCHEDULED_ALERTS = 60` (límite de iOS ~64) y guard para
   cap diario corrupto, con pruebas en `notificationPlan.test.ts`. Gate de
   Fase 0 marcado en el roadmap.
2. **Check-in del día cableado a Inicio — hecho.**
   Helpers puros en `features/planning/model/planner.ts`:
   `checkInForToday` (energía + cubo 30/60/120, caducidad diaria, descarte de
   valores corruptos) y `restrictBlocksToAvailableMinutes` (recorta bloques de
   hoy sin estados). `OverviewScreen` los consume en ambos modos; declarar
   cero minutos entrega un día sin plan con el vacío amable de
   `TodayPlanCard`. Tests: `planning/__tests__/checkIn.test.ts` y caso en
   `OverviewScreen.test.tsx`.
3. **Atajos y entrada concreta (deep links + PWA) — hecho.**
   Mapa canónico en `application/navigation/linking.ts`:
   `sui://app/{inicio|metas?create=1|habitos?create=1|agenda|chat|enfoque?sessionMinutes=|progreso}`
   y el equivalente web `https://xsui.app/app/...`, con guard que no se brinca
   el Bienvenida legal. `AppNavigator` monta el `linking`; `export:web` genera
   `manifest.json` con atajos (Enfocar sesión, Nueva meta, Nuevo hábito, Agenda)
   e inyecta el `<link>`. Tests en `application/navigation/__tests__/`.

### Pendiente (catálogo de esta tanda)

4. **Respaldo manual exportable e importable** para modo local (JSON con
   confirmación explícita antes de fusionar): cubre cambio de teléfono sin nube.
5. **Memoria breve de sesión en Chat** al reabrir el hilo ("Ayer dejamos…"),
   dentro del TTL de 48 h ya existente; nunca sincronizada.
6. **Partir archivos grandes** (`OverviewScreen.tsx`, `useProductivityStore`,
   `productivityRepository`, `theme.ts`) por responsabilidad, PR mecánico
   respaldado por la suite actual.
7. **Actualizar los 14 paquetes Expo desactualizados** con rebuild nativo y
   prueba en dispositivo (PR independiente; desbloquea `expo-system-ui`).
8. **Presupuesto de rendimiento medible:** traces de Sentry sin PII para
   "Inicio útil ≤ 1.5 s" y "primera acción < 90 s".
9. **Un E2E mínimo (Maestro o Detox)** para crear meta offline → cuenta →
   sync → fusión: el flujo de "cero pérdida silenciosa" del PRD.
10. **Embudo de producto en telemetría privada:** primera acción → D1 →
    quinta sesión de foco, como base del rollout gradual y del pitch.
11. **Ritual de cierre nocturno como pieza de demo:** conectar
    `NightlyReportModal` al recordatorio de las 21:30 y presentarlo en pitch.
12. **Tono nica en los mensajes de Sui** (Chat y avisos de seguimiento) sin
    vulgares ni groserías, alineado con el estándar de idioma del repo; apalanca
    el catálogo de copy existente de Accountability en vez de añadir modelo.
