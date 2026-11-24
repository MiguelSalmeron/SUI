# Solidificación técnica y de UX — Pulido de Sui y el Chat

- **Estado:** tres cortes implementados, incluyendo `PlanningPanel`; `npm run check` aprobado. QA visual Android pendiente con código actualizado.
- **Fecha:** 22 de octubre de 2026.
- **Documento base:** [Propuesta de Pulido de UI/UX](PULIDO_UI_UX.md).
- **Fuentes canónicas que respeta:** [PRD](PRD.md), [Sistema de diseño](DESIGN_SYSTEM.md), [Rediseño visual «Atardecer en el lago»](REDISENO_VISUAL.md), [Chat vivo](CHAT_VIVO.md) y [Plan maestro de mejoras](IDEAS_MEJORA_UX_PRODUCTO.md).

Este documento toma las 12 ideas de [`PULIDO_UI_UX.md`](PULIDO_UI_UX.md) (8 del Chat y 4 del resto de la app), las audita línea por línea contra el código real del repositorio, resuelve todas las decisiones abiertas con análisis de alternativas, define la anatomía visual exacta, congela los contratos de estado/tokens/i18n/accesibilidad y deja los prompts de implementación listos por corte.

---

## Estado de implementación — 22 de octubre de 2026

Los apartados de auditoría y prompts que siguen conservan el diagnóstico previo como referencia; este registro describe el resultado implementado.

- **Corte 1:** dock conectado a `useSuiPresence`, sin hablar antes de recibir texto y con límite existente de 110 ms. Crisis y errores tienen prioridad. Lectura usa el rótulo real de metas o hábitos enviados como contexto. Copy ES/EN de §4 aplicado; contador desde 900, naranja desde 950, máximo de 1000; envío naranja, detener primario, vacío neutro. Sugerencias del hilo sólo en reposo, sin petición pendiente ni borrador; tocar rellena y enfoca, sin autoenviar.
- **Corte 2:** portada con `SuiMist`, hero, resplandor radial existente, mascota de 56 dp y título multilínea de marca. `SuiDock.showAvatar` conserva `true` por defecto y evita duplicación en el vacío. Cuatro tarjetas exactas por feature flag; una columna hasta 340 dp. Hilo sin avatares, autores ni horas repetidas; conserva burbuja usuario, propuestas y acciones. `ChatThinking` usa `SuiLoader` de 20 dp, desmontado en background. Separadores por calendario local con `formatDate(Date, opciones)`; fechas inválidas o ≤0 no generan separador.
- **Corte 3:** seguimiento reactivo sólo al cambiar, umbral de 32 dp desde comienzo del arrastre. Píldora flotante disponible también sin streaming; tocar o enviar restaura seguimiento mediante `requestAnimationFrame` y `animated: false`; limpiar también lo restablece. Papelera accesible de 44×44 dp conserva confirmación destructiva. Calendario, Inicio y Progreso usan radios del tema, sombra suave y hairline oscuro; logros desbloqueados conservan borde distintivo. Progreso comparte ancho máximo y porcentaje de marca. `LevelCard` anima sólo con Reduce Motion explícitamente `false` y detiene animación previa. `PlanningPanel` recibe superficie exterior, padding, radio y sombra; conserva separadores internos y comportamiento.

### Evidencia automatizada

- `npm run check`: aprobado completo fuera del sandbox, con código final; salida 0. `check:production` se omite por configuración de desarrollo, según comportamiento existente del script.

- `npm run architecture`: aprobado; 409 archivos fuente, 14 features.
- `npm run architecture:test`: 12 pruebas aprobadas fuera del sandbox; ejecución dentro falló sin diagnóstico útil.
- ESLint sin warnings, Knip, TypeScript y comprobación de dependencias Expo aprobados. Un intento de `deps:check` falló por `ETIMEDOUT`; el reintento respondió `Dependencies are up to date`, sin modificar dependencias.
- `npm test`: 138 suites móviles y 1003 tests aprobados; contratos 14 y Functions 84 tests aprobados.
- `npm run test:rules`: 12 pruebas de reglas y 8 de sincronización aprobadas con emuladores.
- Cobertura incluye propuestas activadas/desactivadas, cuatro entradas, borrador sin autoenvío, 899/900/949/950 caracteres, presencia sin tokens, crisis, detener/reintentar, confirmación destructiva, fechas locales e inválidas, anchos 320/340/375 dp, lectura durante streaming, umbrales 31/32/33 dp, retorno al fondo, limpieza, Reduce Motion `true/null`, background y desmontaje. Mocks de tema completados según contrato real.
- Prettier aplicado sólo sobre los 22 archivos intervenidos; comprobación explícita de esos archivos y `git diff --check` aprobados. `npm run format:changed` detecta 20 archivos del WIP ajeno sin formato, todos fuera de esta intervención; se conservaron intactos. Dentro del sandbox el script falla por `spawnSync git EPERM`; ese diagnóstico se obtuvo repitiéndolo fuera. Detector estático Impeccable sin hallazgos; no constituye QA visual.
- Índice Git conservado byte por byte contra el inicio de la sesión. WIP existente preservado. Sin commit, push, deploy ni publicación APK.

### QA visual pendiente

Android físico detectado: M2101K7BG. `com.sui.app` instalado con `versionName=1.1.0`, `versionCode=16`, actualizado el 21 de octubre; flags sin `DEBUGGABLE`. Expo Go ausente. Ese binario no valida el bundle modificado; no se realizaron rondas visuales ni cambios de configuración del teléfono.

Quedan pendientes claro/oscuro, ES/EN, 320/375 dp, fuente grande, teclado, TalkBack, Reduce Motion y streaming real largo con código actualizado. Máximo dos rondas visuales cuando exista cliente compatible. `DESIGN_SYSTEM.md` conserva su WIP previo: actualización canónica pospuesta hasta QA físico, según §7.

---

## 0. Auditoría forense: qué dice la propuesta vs. qué hay hoy en el código

Antes de diseñar o tocar una sola línea, verificamos el estado exacto del árbol de código en `apps/mobile/src/`. El hallazgo principal es que **más de la mitad de la infraestructura necesaria ya está construida y testeada en el repo, pero desconectada de las pantallas**.

### 0.1. Mapa de estado real en el repo

| Idea de `PULIDO_UI_UX.md`                           | Estado real en código hoy                                                                                   | Evidencia exacta (archivo y líneas)                                                                                                                                                                                                                                                               |
| :-------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **2.1. Devolverle la vida al dock**                 | **Piezas listas, pero desconectadas**                                                                       | `useSuiPresence.ts` (l. 1–87) y `SuiDock.tsx` (l. 1–76) ya existen y tienen tests al 100 %, pero `ChatScreen.tsx:129-132` monta `<SuiDock presence="resting" speakSignal={0} label={null} animated={false} />` hardcodeado.                                                                       |
| **2.2. Reanclar el vacío al plan**                  | **Pendiente**                                                                                               | `shared/i18n/messages/chat.ts:73-77` sigue diciendo _«Estoy aquí para escucharte. Cuéntame cómo te sientes hoy»_ y _«Escribe lo que sientes…»_.                                                                                                                                                   |
| **2.3. Darle portada al chat**                      | **Primitivas listas (`SuiMist`, `heroSurface`, `SuiAnimatedMark`), falta armar la portada en `ChatScreen`** | `SuiMist.tsx` ya existe en `shared/ui/SuiMist.tsx` y se usa en `OverviewScreen.tsx:342` y `PomodoroScreen.tsx:298`. `ChatScreen.tsx:500-519` sigue siendo un `ScrollView` plano con chips sueltos.                                                                                                |
| **2.4. Quitar cabecera repetida y agrupar por día** | **Pendiente**                                                                                               | `ChatMessage.tsx:89, 97-107` pinta `<SuiAvatar size={36} />`, nombre `"Sui"` y `timeLabel` en cada respuesta, más `userTime` en cada burbuja del usuario.                                                                                                                                         |
| **2.5. Que el composer deje de delatarse**          | **Pendiente**                                                                                               | `ChatInput.tsx:86-92` muestra `{text.length}/1000` siempre (incluso en `0/1000`). El botón de enviar (`l. 127`) usa `colors.primary` en vez de `colors.flame`.                                                                                                                                    |
| **2.6. Quitar sugerencia duplicada**                | **Pendiente (1 línea de guarda + rediseño vacío)**                                                          | `ChatScreen.tsx:555` muestra `quickRow` cuando `messages.length > 0 && phase === 'idle' && !busy`, **incluso cuando `draft` ya tiene texto** y el teclado está abierto.                                                                                                                           |
| **2.7. Camino de vuelta al final («Ir al final»)**  | **Pendiente**                                                                                               | `ChatScreen.tsx:112, 530-551` lleva `followEnd` en un `useRef(true)` sin estado reactivo para montar la píldora flotante.                                                                                                                                                                         |
| **2.8. Sacar acción destructiva del texto corrido** | **Pendiente**                                                                                               | `ChatScreen.tsx:198-208` pinta `<Text style={styles.headerBtnText}>{t('chat.clear')}</Text>` ("Limpiar") en texto plano en `headerRight`.                                                                                                                                                         |
| **3.1. Terminar «Atardecer»**                       | **50 % hecho, 50 % pendiente**                                                                              | `GoalsScreen.tsx` y `HabitsScreen.tsx` **ya migraron** a `radius.xl` + `elevation.soft` + `floatingBorder`. Faltan `CalendarScreen.tsx`, `SummaryScreen.tsx` (+ `LevelCard`, `WeeklyChart`, `AchievementGrid`), filas `timelineRow`/`firstRunCard` de `OverviewScreen.tsx` y `PlanningPanel.tsx`. |
| **3.2. Voz tipográfica en títulos**                 | **Parcial**                                                                                                 | `OverviewScreen` y `HabitsScreen` ya usan `type.brandDisplaySm` en su porcentaje; falta consolidar la disciplina en Chat y Progreso.                                                                                                                                                              |
| **3.3. Diálogos propios en vez de `Alert.alert`**   | **100 % HECHO**                                                                                             | `shared/ui/ActionSheet.tsx` ya fue creado y conectado en `GoalsScreen.tsx:474` y `HabitsScreen.tsx:374`, junto con `ConfirmModal` para eliminar. No queda ningún `Alert.alert` en Metas ni Hábitos.                                                                                               |
| **3.4. Una cifra protagonista por pantalla**        | **Hecho en Inicio y Hábitos; falta en Progreso**                                                            | En `SummaryScreen.tsx:246`, `todayRate` usa `type.headlineLg` mientras `LevelCard.tsx:87` usa `type.brandTitle`.                                                                                                                                                                                  |

---

## 1. Arquitectura Visual del Chat: Antes vs. Después

### 1.1. Estado vacío del Chat (`messages.length === 0`)

```text
ANTES (Wrapper genérico / diario)                DESPUÉS (Portada Sui «Atardecer en el lago»)
┌──────────────────────────────────────┐         ┌──────────────────────────────────────┐
│ ←  (o_o) Sui                 Limpiar │         │ ←  Sui                          [🗑] │
├──────────────────────────────────────┤         ├──────────────────────────────────────┤
│                                      │         │   ░░░░░ Bruma SuiMist (SVG) ░░░░░░   │
│                                      │         │  ┌────────────────────────────────┐  │
│       ¿En qué avanzamos hoy?         │         │  │       ( •  • )  56 dp          │  │
│    Estoy aquí para escucharte.       │         │  │    ¿En qué avanzamos hoy?      │  │
│   Cuéntame cómo te sientes hoy.      │         │  │  Contame una idea o una meta   │  │
│                                      │         │  │  grande y la bajamos a 3–5     │  │
│  [ Convertir idea ] [ Dividir meta ] │         │  │  pasos para enfocar hoy.       │  │
│  [ ¿Qué hago ahora? ] [ Mis metas ]  │         │  └────────────────────────────────┘  │
│         [ Retomar un hábito ]        │         │  ┌───────────────┐ ┌───────────────┐ │
│                                      │         │  │ 💡            │ │ 🌿            │ │
│   Tu conversación se borra a 48 h.   │         │  │ Idea a pasos  │ │ Dividir meta  │ │
│                                      │         │  │ 3–5 acciones  │ │ Hitos cortos  │ │
├──────────────────────────────────────┤         │  └───────────────┘ └───────────────┘ │
│ ( Escribe lo que sientes…      [↑] ) │         │  ┌───────────────┐ ┌───────────────┐ │
│                              0/1000  │         │  │ ⚡            │ │ 🔁            │ │
└──────────────────────────────────────┘         │  │ ¿Qué hago ya? │ │ Retomar hábito│ │
                                                 │  │ Bloque ≤20m   │ │ Paso mínimo   │ │
                                                 │  └───────────────┘ └───────────────┘ │
                                                 │   Se guarda sólo acá por 48 horas.   │
                                                 ├──────────────────────────────────────┤
                                                 │ ( Escribe una idea, meta o…    [↑] ) │
                                                 └──────────────────────────────────────┘
```

### 1.2. Conversación activa (`messages.length > 0`)

```text
ANTES (Log repetitivo)                           DESPUÉS (Conversación limpia con presencia)
┌──────────────────────────────────────┐         ┌──────────────────────────────────────┐
│ ←  (o_o) Sui (estático)      Limpiar │         │ ←  ( -  - ) Sui                 [🗑] │
├──────────────────────────────────────┤         │             Tomo en cuenta tus metas │
│                   ┌────────────────┐ │         ├──────────────────────────────────────┤
│                   │ Quiero ordenar │ │         │                 Hoy                  │
│                   │ mi entrega     │ │         │                                      │
│                   │          14:20 │ │         │                   ┌────────────────┐ │
│                   └────────────────┘ │         │                   │ Quiero ordenar │ │
│ (o_o) Sui 14:20                      │         │                   │ mi entrega     │ │
│ Podemos partirla en tres bloques     │         │                   └────────────────┘ │
│ cortos para hoy...                   │         │                                      │
│                                      │         │ Podemos partirla en tres bloques     │
│                   ┌────────────────┐ │         │ cortos para hoy...                   │
│                   │ Dale con eso   │ │         │                                      │
│                   │          14:21 │ │         │                   ┌────────────────┐ │
│                   └────────────────┘ │         │                   │ Dale con eso   │ │
│ (o_o) Sui 14:21                      │         │                   └────────────────┘ │
│ Aquí tienes la propuesta:            │         │                                      │
│ ┌──────────────────────────────────┐ │         │ Aquí tienes la propuesta:            │
│ │ Propuesta · sin guardar          │ │         │ ┌──────────────────────────────────┐ │
│ └──────────────────────────────────┘ │         │ │ Propuesta · sin guardar          │ │
│ [Copiar] [Reintentar]                │         │ └──────────────────────────────────┘ │
├──────────────────────────────────────┤         │ [Copiar] [Reintentar]                │
│ [Idea] [Meta] [Ahora] (aun tipeando) │         │            ( ↓ Ir al final )         │
│ ( Escribiendo respuesta...     [↑] ) │         ├──────────────────────────────────────┤
│                             24/1000  │         │ ( Escribiendo respuesta...     [🔥] ) │
└──────────────────────────────────────┘         └──────────────────────────────────────┘
```

---

## 2. Exploración profunda de las 8 ideas del Chat

### 2.1. Devolverle la vida al dock (`SuiDock` + `useSuiPresence`)

#### Diagnóstico técnico

En `ChatScreen.tsx:129-132`, el `headerTitle` está memoizado con `[]`:

```tsx
const headerTitle = useCallback(
  () => <SuiDock presence="resting" speakSignal={0} label={null} animated={false} />,
  [],
);
```

Mientras tanto, `useSuiPresence.ts` ya implementa toda la lógica reactiva y `SuiDock.tsx` ya mapea cada `PresenceState` a su `PresencePose` (`idle`, `listen`, `think`, `read`, `speak`, `warm`, `concern`).

#### El puente exacto entre `ChatScreen` y `useSuiPresence`

`ChatScreen` maneja dos variables de estado para la espera:

- `phase = deriveChatPhase(activeMessage, lastAssistant)` (`'idle' | 'thinking' | 'streaming' | 'error'`)
- `activity: { assistantId: string; label: TranslationKey } | null`, donde `activityForProfile(profileCard)` devuelve `'chat.activity.goals'`, `'chat.activity.habits'` o `'chat.activity.waiting'` (y `'chat.activity.next'` cuando se usa una sugerencia de plan).

Por su parte, `useSuiPresence` recibe `waitingPhase: 'thinking' | 'remembering' | null`. Para que el dock y la burbuja de espera hablen el mismo idioma sin desincronizarse:

```ts
const activeActivityLabel = activity?.assistantId === streamingId ? activity.label : null;

const waitingPhase: 'thinking' | 'remembering' | null =
  phase !== 'thinking'
    ? null
    : activeActivityLabel === 'chat.activity.goals' ||
        activeActivityLabel === 'chat.activity.habits'
      ? 'remembering'
      : 'thinking';

const {
  presence,
  speakSignal,
  label: presenceLabel,
} = useSuiPresence({
  streamingMessage: activeMessage,
  lastAssistant: messages.find((m) => m.id === lastAssistantId),
  waitingPhase,
  overlayVisible,
  draft,
});

// Si hay una actividad específica activa mientras piensa/lee, el dock puede
// mostrar el label de `useSuiPresence` (o mantener `presenceLabel` para no
// duplicar palabra por palabra el `waitingText` de la burbuja).
```

#### ¿Por qué nunca «miente» hablando sin texto?

El riesgo señalado en `PULIDO_UI_UX.md` (§2.1) —que la mascota mueva el cuerpo en pose `speak` antes de que llegue el primer token— ya está blindado en `useSuiPresence.ts:52`:

- `presence` sólo pasa a `'speaking'` cuando `streamingMessage && streamingMessage.content.length > 0`.
- Mientras `streamingMessage.content.length === 0`, `presence` permanece en `'reading'` o `'thinking'` (con el cuerpo de Sui completamente quieto y sólo los ojos en pose de lectura/pensamiento).
- Además, `speakSignal` tiene un limitador monotónico de `SPEAK_INTERVAL_MS = 110` ms basado en `Date.now()`, por lo que un stream rápido de 40 tokens por segundo no satura el hilo de UI ni provoca re-renders innecesarios en `navigation.setOptions`.

#### Caso borde: ¿Qué pasa cuando la portada del vacío (§2.3) también tiene a Sui?

- **Problema:** Si en el estado vacío (`messages.length === 0`) la portada muestra un `SuiAnimatedMark` grande de `56 dp` y el header muestra `SuiDock` con otro `SuiAnimatedMark` de `36 dp`, el usuario ve **dos mascotas respirando a 80 dp de distancia**.
- **Alternativas evaluadas:**
  1. _Dejar las dos mascotas visibles:_ rompe el principio §2 y §9 del Sistema de Diseño («una sola superficie/indicador protagonista por pantalla»).
  2. _Dejar sólo el dock de 36 dp y poner un doodle estático en la portada:_ desperdicia la oportunidad de ver a Sui grande con sus poses (`idle` → `listen` cuando escribís tu primera idea).
  3. **Decisión elegida (Relevo limpio Portada → Dock):**
     - En el **Corte 1** (donde aún no existe la portada del Corte 2), `SuiDock` con avatar de 36 dp está activo siempre, incluso en `messages.length === 0`.
     - En el **Corte 2** (cuando entra la portada), mientras `messages.length === 0` la mascota viva de `56 dp` vive dentro de la portada (conectada a `pose={POSES[presence]}`) y el `SuiDock` del header oculta el avatar de `36 dp` (o muestra sólo el nombre `Sui`). En cuanto se envía el primer mensaje (`messages.length > 0`), la portada se desmonta y el avatar de `36 dp` aparece en `SuiDock`.

---

### 2.2. Reanclar el estado vacío al plan

#### Diagnóstico de producto y copy

Hoy el usuario entra al chat y lee:

1. Título: _«¿En qué avanzamos hoy?»_ (promesa de acción/plan).
2. Subtítulo: _«Estoy aquí para escucharte. Cuéntame cómo te sientes hoy.»_ (promesa de diario terapéutico).
3. Placeholder: _«Escribe lo que sientes…»_ (promesa de desahogo).

Esa contradicción en tres líneas desorienta en la primera sesión: la persona no sabe si pedirle un plan de estudio o desahogarse, y termina escribiendo mensajes vagos que no activan el flujo estrella del producto (`ChatPlanCard`: **idea → 3–5 pasos → enfocar en Pomodoro**).

#### Tabla comparativa de copy (ES / EN)

| Clave                   | Hoy                                                         | Propuesta solidificada (ES)                                                                            | Propuesta solidificada (EN)                                                                                    | Por qué funciona                                                                                                             |
| :---------------------- | :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| `chat.hello`            | `¿En qué avanzamos hoy?`                                    | `¿En qué avanzamos hoy?`                                                                               | `What shall we move forward today?`                                                                            | Corto (23 chars), directo, entra en 1 línea con `brandDisplaySm` incluso a 320 dp.                                           |
| `chat.empty`            | `Estoy aquí para escucharte. Cuéntame cómo te sientes hoy.` | `Cuéntame una idea o una meta grande y la partimos en 3 a 5 pasos cortos para enfocar el primero hoy.` | `Share an idea or a big goal and we’ll break it into 3–5 small steps so you can focus on the first one today.` | Explica exactamente la mecánica del producto (_idea/meta → 3–5 pasos → enfocar hoy_) sin tono imperativo ni culpa.           |
| `chat.inputPlaceholder` | `Escribe lo que sientes…`                                   | `Escribe una idea, una meta o qué te frena…`                                                           | `Write an idea, a goal, or what’s blocking you…`                                                               | Ancla al plan (_idea, meta_), pero incluye _«qué te frena»_ para alojar con naturalidad el bloqueo emocional o el cansancio. |

---

### 2.3. Darle portada al chat (Superficie de marca + Grilla 2×2)

#### Anatomía de la portada (`messages.length === 0`)

Para que el Chat se reconozca al instante como hermano de **Inicio** (`TodayPlanCard`) y de **Bienvenida** (`IntentionPicker`), la portada combina tres piezas que ya existen en el sistema:

1. **Fondo con bruma (`SuiMist`):**
   - Contenedor `heroShell` con `position: 'relative'` y `<SuiMist />` absoluto detrás de la tarjeta de portada, idéntico a `planShell` en `OverviewScreen.tsx:341, 554-558`.
2. **Tarjeta protagonista (`heroCard`):**
   - `backgroundColor: colors.heroSurface` (`#0B132B` en claro, `#174D69` en oscuro).
   - `borderRadius: radius.xl` (`28`), `...elevation.soft`, `padding: SPACING.lg`, `overflow: 'hidden'`.
   - Resplandor radial SVG interno (`flame` con opacidad `0.22 → 0` arriba a la derecha, igual que `TodayPlanCard.tsx:71-75`).
   - Mascota protagonista: `<SuiAnimatedMark size={56} pose={POSES[presence]} speakSignal={speakSignal} />`. Cuando el usuario empieza a escribir en el input con el chat vacío, `presence` pasa a `'listening'` y la mascota grande en la portada cambia su ritmo de respiración y atención.
   - Título: `t('chat.hello')` en `type.brandDisplaySm`, `color: colors.onHeroSurface`.
   - Subtítulo: `t('chat.empty')` en `type.bodyMd`, `color: colors.onHeroSurfaceVariant`.
3. **Grilla 2×2 de puertas de entrada (4 tarjetas, nunca 5):**
   - **Problema detectado en el código actual:** `ChatScreen.tsx:133-146` arma `suggestions` con **5 elementos** cuando `PRODUCT_CONFIG.chatPlanProposalsEnabled` es `true` (`idea`, `split`, `now`, `goals`, `habit`). En una grilla 2×2, 5 elementos dejan una tarjeta despareja al final.
   - **Solución:** separar `emptySuggestions` (siempre **4 tarjetas** para la grilla 2×2 del vacío, cada una con `icon`, `label`, `description` y `prompt`) de `quickSuggestions` (las píldoras compactas horizontales en el hilo):

|     Posición      | Con `chatPlanProposalsEnabled = true`        | Con `chatPlanProposalsEnabled = false`   | Icono (`Ionicons`)                     | Descripción corta (`bodySm`)                                                                                    |
| :---------------: | :------------------------------------------- | :--------------------------------------- | :------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| **1 (Sup. Izq.)** | `chat.plan.idea` (_Convertir idea en pasos_) | `chat.quick.plan` (_Planear mi día_)     | `bulb-outline` / `compass-outline`     | `chat.quick.ideaDesc` (_Bajar una idea a 3–5 pasos_) / `chat.quick.planDesc` (_Elegir por dónde empezar hoy_)   |
| **2 (Sup. Der.)** | `chat.plan.split` (_Dividir una meta_)       | `chat.quick.now` (_¿Qué hago ahora?_)    | `git-branch-outline` / `flash-outline` | `chat.quick.splitDesc` (_Partir una meta en hitos cortos_) / `chat.quick.nowDesc` (_Un avance de hasta 20 min_) |
| **3 (Inf. Izq.)** | `chat.quick.now` (_¿Qué hago ahora?_)        | `chat.quick.goals` (_Revisar mis metas_) | `flash-outline` / `flag-outline`       | `chat.quick.nowDesc` (_Un avance de hasta 20 min_) / `chat.quick.goalsDesc` (_Ver qué meta necesita foco_)      |
| **4 (Inf. Der.)** | `chat.quick.habit` (_Retomar un hábito_)     | `chat.quick.habit` (_Retomar un hábito_) | `repeat`                               | `chat.quick.habitDesc` (_Volver sin culpa con algo simple_)                                                     |

- **Responsive y letra grande (`<= 340 dp`):**
  Igual que en `IntentionPicker.tsx:35, 124-126`, se consulta `const { width } = useWindowDimensions(); const compact = width <= 340;`. En ancho normal cada celda tiene `width: '48%', flexGrow: 1`; en `compact` (`<= 340 dp`) pasa a columna vertical (`width: '100%'`) para que ni en inglés ni con `FONT_SCALE_MAP.large` se trunquen los títulos.
- **Estilo de cada tarjeta de sugerencia:**
  `backgroundColor: colors.surface`, `borderRadius: radius.lg` (`20`), `...elevation.soft`, `borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0`, `borderColor: colors.outlineVariant`, `padding: SPACING.md`, `minHeight: 92`. Icono de `18 dp` (`colors.primary`) dentro de un círculo suave de `32×32 dp` (`colors.primaryContainer`), título en `type.labelLg` (`colors.onSurface`) y descripción en `type.bodySm` (`colors.onSurfaceVariant`).

---

### 2.4. Dejar de repetir la cabecera cuarenta veces (y agrupar por día)

#### Diagnóstico

En `ChatMessage.tsx:84-108`, cada mensaje de Sui monta `botHeader` (`<SuiAvatar size={36} />` + `"Sui"` + `HH:mm`), y cada mensaje del usuario monta `userTime` (`HH:mm`). En una conversación de 8 idas y vueltas, hay 8 cabezas de Sui iguales apiladas verticalmente y 16 horas.

#### Reglas de diseño congeladas

1. **Mensajes del usuario (`isUser === true`):**
   - Conservan su burbuja a la derecha (`maxWidth: '82%'`, `backgroundColor: colors.surfaceContainerLow`, `borderRadius: 18`, `testID="chat-user-surface"`).
   - Se elimina `<Text style={styles.userTime}>{timeLabel}</Text>`. La burbuja queda limpia, sólo con `userText` (`type.bodyLg`, `colors.onSurface`).
2. **Mensajes de Sui (`isUser === false`):**
   - **Mientras espera el primer token (`showWaiting === true`, es decir `active && message.content.length === 0`):**
     Se muestra una fila horizontal liviana con `<ChatThinking />` (`testID="chat-thinking"`, el arco de 20 dp del sistema de diseño) y al lado `<Text accessibilityLiveRegion="polite" style={styles.waitingLabel}>{waitingText ?? t('chat.activity.waiting')}</Text>`. Esto cumple estrictamente con el Sistema de Diseño (§12: _«Flujo conversacional → indicador dentro del hilo, atado a su mensaje»_).
   - **En cuanto llega el primer token (`showWaiting === false`):**
     No se renderiza `<SuiAvatar size={36} />`, ni `botAuthor` (`"Sui"`), ni `botTime`. El bloque `botContent` (`testID="chat-assistant-content"`) ocupa todo el ancho con el texto en `type.bodyLg` (`colors.onSurface`) y `<StreamingCursor />` mientras `active && !message.error`.
   - **Acciones al pie del último mensaje de Sui (`isLastAssistant`):**
     Conservan exactamente su comportamiento y accesibilidad actual (`Detener` durante streaming; `Copiar` y `Reintentar` al terminar).
3. **Separadores de día en `ChatScreen.tsx`:**
   - Función pura `dayLabelForMessage(createdAt: number, now: Date, t, formatDate)`:
     - Si `createdAt <= 0` (por ejemplo, en mocks de tests con `createdAt: 0`), no renderiza separador o lo agrupa bajo el mismo bloque sin ensuciar tests unitarios que no prueban fechas.
     - Si `localDateKey(new Date(createdAt)) === localDateKey(now)` → `t('chat.day.today')` (`"Hoy"` / `"Today"`).
     - Si corresponde al día calendario anterior → `t('chat.day.yesterday')` (`"Ayer"` / `"Yesterday"`).
     - En otro caso → `formatDate(localDateKey(new Date(createdAt)))`.
   - En `renderItem` de la `FlatList` (`ChatScreen.tsx:434`), se recibe `{ item, index }`. Si `item.createdAt > 0` y (`index === 0` o `localDateKey(new Date(messages[index - 1].createdAt)) !== localDateKey(new Date(item.createdAt))`), se pinta arriba del mensaje:
     ```tsx
     <Text style={styles.daySeparator} testID="chat-day-separator">
       {dayLabel}
     </Text>
     ```
   - Estilo de `daySeparator`: `...type.labelXs`, `color: colors.onSurfaceVariant`, `textAlign: 'center'`, `marginTop: SPACING.xs`, `marginBottom: SPACING.md`. Sin fondo, sin borde, sin pastilla.

---

### 2.5. Que el composer deje de delatarse (`ChatInput.tsx`)

#### 1. Contador de caracteres condicional

- **Hoy:** `<Text style={[styles.counter, nearLimit && styles.counterNearLimit]}>{text.length}/1000</Text>` está siempre montado.
- **Decisión:**
  - Exportar `export const COUNTER_VISIBLE_AT = 900;` (90 % de `MAX_INPUT_CHARS = 1000`).
  - Mantener `const nearLimit = text.length >= 950;` para cambiar el color de `colors.onSurfaceVariant` a `colors.flame`.
  - Renderizar el nodo `<Text>` **únicamente cuando `text.length >= COUNTER_VISIBLE_AT`**.
  - **Ventaja doble:** desaparece la sensación de formulario burocrático y el composer gana `~20 dp` de aire vertical mientras escribís mensajes normales.

#### 2. Máquina de 3 estados para el botón de acción (resolución de la decisión abierta sobre el naranja)

La duda planteada en `PULIDO_UI_UX.md` (§2.5) es legítima: si el botón de enviar fuera naranja (`colors.flame`) todo el tiempo, cansaría la vista y competiría con la lectura de las respuestas de Sui.
Al modelarlo como una **máquina de 3 estados**, el naranja sólo aparece cuando tiene sentido semántico:

| Estado del composer           | Condición en `ChatInput.tsx`                                 | Fondo del botón (`44×44 dp`)     | Color del ícono (`22 dp`) | Ícono (`Ionicons`) | Por qué no satura                                                                                |
| :---------------------------- | :----------------------------------------------------------- | :------------------------------- | :------------------------ | :----------------: | :----------------------------------------------------------------------------------------------- |
| **1. En reposo / vacío**      | `!isStopping && trimmedLength === 0` (`sendDisabled = true`) | `colors.surfaceContainerHighest` | `colors.onSurfaceVariant` |     `arrow-up`     | Mientras pensás o leés, el botón es neutro y silencioso.                                         |
| **2. Listo para enviar**      | `!isStopping && trimmedLength > 0` (`sendDisabled = false`)  | **`colors.flame`**               | **`colors.onFlame`**      |     `arrow-up`     | Se enciende en naranja **sólo** cuando ya escribiste y enviar es la acción prioritaria.          |
| **3. Respondiendo (Detener)** | `isStopping === true` (`busy === true`)                      | `colors.primary`                 | `colors.onPrimary`        |       `stop`       | Mientras Sui transmite texto, el botón pasa a azul calmo para no distraer la lectura del stream. |

---

### 2.6. Quitar la sugerencia duplicada

#### Diagnóstico

En `ChatScreen.tsx:555`:

```tsx
{messages.length > 0 && phase === 'idle' && !busy && (
  <ScrollView horizontal ... style={styles.quickRow}>
```

Hoy, si estás en medio de una conversación (`messages.length > 0`) y tocás una sugerencia (o empezás a escribir en el input), `draft` se llena y el teclado sube, pero `quickRow` **sigue visible arriba del input**, ocupando una franja horizontal entera con las mismas opciones que acabás de tocar.

#### Regla congelada

- Condición exacta para `quickRow`:
  ```tsx
  {messages.length > 0 && phase === 'idle' && !busy && draft.trim().length === 0 && (
  ```
- Comportamiento resultante:
  1. **Chat vacío (`messages.length === 0`):** sólo se ve la grilla 2×2 de la portada (en Corte 1, las sugerencias del vacío). `quickRow` no existe.
  2. **Sui terminó de hablar y el input está vacío (`messages.length > 0 && !busy && draft.trim().length === 0`):** aparece `quickRow` encima del composer para continuar el hilo con un toque.
  3. **El usuario toca un chip de `quickRow` o escribe una letra (`draft.trim().length > 0`):** `quickRow` desaparece al instante, dejando limpio el composer.
  4. **El usuario borra todo el borrador (`draft === ''`):** `quickRow` vuelve a ofrecerse suavemente.

---

### 2.7. Un camino de vuelta al final («Ir al final»)

#### Diagnóstico técnico

En `ChatScreen.tsx:112` y `530-551`, el seguimiento del fondo de la lista se controla con:

```tsx
const followEnd = useRef(true);
const userScrolling = useRef(false);
```

Cuando el usuario arrastra la lista hacia arriba (`onScrollBeginDrag`), `followEnd.current` se pone en `false`, y en `onScroll` sólo vuelve a `true` cuando `distance <= SPACING.xl` (`32 dp`). Como `followEnd` es un `ref`, la interfaz nunca se entera de que el usuario quedó arriba mientras Sui sigue escribiendo abajo.

#### Diseño técnico sin penalizar el rendimiento de `onScroll`

No queremos hacer `setState` en cada evento de `onScroll` (que corre cada 16 ms). La solución es sincronizar un booleano de estado **sólo en los flancos de cambio**:

```tsx
const [awayFromEnd, setAwayFromEnd] = useState(false);

const setFollow = useCallback((next: boolean) => {
  followEnd.current = next;
  setAwayFromEnd((prev) => (prev === !next ? prev : !next));
}, []);
```

- En `onScrollBeginDrag`: no apagamos `followEnd` a ciegas en un micro-toque; marcamos `userScrolling.current = true` y en `onScroll` calculamos `const isNearBottom = distance <= SPACING.xl; setFollow(isNearBottom);` (manteniendo además `followEnd.current = false` si `onScrollBeginDrag` se dispara con distancia > `SPACING.xl` para respetar el test existente en `ChatPresence.test.tsx:424`).
- En `beginRequest` (al enviar un mensaje) y al tocar la píldora «Ir al final»: llamamos `setFollow(true)` y `listRef.current?.scrollToEnd({ animated: false })`.

#### ¿Cuándo se muestra la píldora flotante?

En `PULIDO_UI_UX.md` (§2.7): _«visible sólo cuando se está arriba y hay respuesta en curso»_ (o cuando te fuiste arriba en el hilo).

- Condición: `messages.length > 0 && awayFromEnd && busy` (o `messages.length > 0 && awayFromEnd` para que también sirva en hilos largos ya terminados; si además `busy` es `true`, la píldora es crítica porque hay texto nuevo entrando abajo).
- **Recomendación congelada:** mostrarla cuando `messages.length > 0 && awayFromEnd` (cubre tanto el streaming activo como subir a leer un hilo largo), con:
  - Contenedor posicionado de forma absoluta centrado en la parte inferior del área de la `FlatList` (`bottom: SPACING.sm`, `alignSelf: 'center'`).
  - Estilo: `backgroundColor: colors.surface`, `borderRadius: radius.full`, `...elevation.floating`, `borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0`, `borderColor: colors.outlineVariant`, `paddingHorizontal: SPACING.md`, `minHeight: 40`, `flexDirection: 'row'`, `alignItems: 'center'`, `gap: SPACING.xs`.
  - Contenido: `<Ionicons name="arrow-down" size={16} color={colors.primary} />` + `<Text style={styles.jumpToEndText}>{t('chat.jumpToEnd')}</Text>`.
  - Accesibilidad: `accessibilityRole="button"`, `accessibilityLabel={t('chat.jumpToEnd')}`, `hitSlop={6}` (garantiza ≥ 44 dp de área táctil), `testID="chat-jump-to-end"`.

---

### 2.8. Sacar la acción destructiva del texto corrido

#### Diagnóstico

En `ChatScreen.tsx:198-208`:

```tsx
headerRight: () => (
  <TouchableOpacity
    onPress={confirmClear}
    style={styles.headerBtn}
    hitSlop={8}
    accessibilityRole="button"
    accessibilityLabel={t('chat.clearTitle')}
  >
    <Text style={styles.headerBtnText}>{t('chat.clear')}</Text>
  </TouchableOpacity>
),
```

Problemas de esto hoy:

1. `"Limpiar"` en `type.labelLg` y `colors.primary` parece una acción principal positiva («Guardar» / «Listo»), cuando en realidad es una **acción destructiva** que borra todo el hilo.
2. En teléfonos de `320 dp` de ancho, la palabra `"Limpiar"` / `"Clear"` le quita espacio horizontal al `headerTitle` (`SuiDock`), haciendo que el subtítulo de estado (`"Tomo en cuenta tus metas…"`) tenga menos espacio para respirar.

#### Solución congelada

- Reemplazar el contenido de `headerRight` por un botón de icono discreto de `44×44 dp`:
  ```tsx
  headerRight: () => (
    <TouchableOpacity
      onPress={confirmClear}
      style={styles.headerIconBtn}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={t('chat.clearTitle')}
      testID="chat-clear-button"
    >
      <Ionicons name="trash-outline" size={20} color={theme.colors.onSurfaceVariant} />
    </TouchableOpacity>
  ),
  ```
- **Por qué `trash-outline` directo al `ConfirmModal` existente:**
  - En el header del chat sólo existe una acción secundaria (limpiar la conversación). Poner un menú de tres puntos (`⋯`) para abrir un `ActionSheet` con una sola opción que luego abre `ConfirmModal` obligaría a hacer **3 toques** para limpiar el chat.
  - Con el icono `trash-outline` en `colors.onSurfaceVariant` que abre directamente el `ConfirmModal` destructivo (`testID="chat-clear-confirmation"`), la acción queda a 2 toques (icono + confirmar), no compite con el `SuiDock`, y mantiene el contrato exacto que ya verifica `ChatPresence.test.tsx:185` (`headerRight().props.onPress()`).

---

## 3. Exploración profunda de las 4 ideas del resto de la app

### 3.1. Terminar «Atardecer» donde falta (Mapa exacto de estilos)

Como verificamos en la auditoría (§0.1), `GoalsScreen.tsx` y `HabitsScreen.tsx` **ya fueron migradas** al lenguaje «Atardecer en el lago». Para que las 5 pantallas principales + Progreso hablen exactamente el mismo idioma visual, esto es lo único que falta tocar en el **Corte 3**:

| Archivo                                                                             | Estilo actual (plano / inconsistente)                                                      | Estilo solidificado («Atardecer»)                                                                                                                       |
| :---------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CalendarScreen.tsx` (`calendarCard`, l. 510)                                       | `borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: radius.xl` (sin sombra) | `borderRadius: radius.xl, ...elevation.soft, borderWidth: floatingBorder, borderColor: colors.outlineVariant`                                           |
| `CalendarScreen.tsx` (`ghostRow`, l. 605 y `dayRow`, l. 639)                        | `borderWidth: 1, borderColor: colors.outlineVariant, borderRadius: radius.lg` (sin sombra) | `borderRadius: radius.lg, ...elevation.soft, borderWidth: floatingBorder, borderColor: colors.outlineVariant`                                           |
| `CalendarScreen.tsx` (`monthTitle`, l. 534 y `detailTitle`, l. 586)                 | `textTransform: 'capitalize'` (produce `"Octubre De 2026"`)                                | Quitar `textTransform: 'capitalize'` y aplicar helper `capitalizeFirst(text)` en el render, igual que `OverviewScreen.tsx:239`.                         |
| `OverviewScreen.tsx` (`firstRunCard`, l. 512 y `timelineRow`, l. 622)               | `borderWidth: 1, borderColor: colors.outlineVariant` (sin sombra)                          | `...elevation.soft, borderWidth: floatingBorder, borderColor: colors.outlineVariant`                                                                    |
| `SummaryScreen.tsx` (`content`, l. 189)                                             | Sin `maxWidth` ni centrado                                                                 | Añadir `width: '100%', maxWidth: SCREEN_MAX_CONTENT_WIDTH, alignSelf: 'center'` (cumple §14 del Sistema de Diseño).                                     |
| `SummaryScreen.tsx` (`insightCard`, l. 193; `todayCard`, l. 223; `StatBox`, l. 166) | `borderRadius: 16` literal y `borderWidth: 1`                                              | `borderRadius: radius.xl` (en `insightCard` y `todayCard`) / `radius.lg` (en `StatBox`), `...elevation.soft`, `borderWidth: floatingBorder`.            |
| `LevelCard.tsx` (`card`, l. 57 y animación l. 19)                                   | `borderRadius: 18, borderWidth: 1`, y `Animated.timing` sin consultar `useReduceMotion`    | `borderRadius: radius.xl, ...elevation.soft, borderWidth: floatingBorder`, y si `reduceMotion !== false`, `anim.setValue(level.progress)` directo.      |
| `WeeklyChart.tsx` (`card`, l. 70)                                                   | `borderRadius: 16, borderWidth: 1`                                                         | `borderRadius: radius.xl, ...elevation.soft, borderWidth: floatingBorder`.                                                                              |
| `AchievementGrid.tsx` (`badge`, l. 124)                                             | `borderRadius: 18, borderWidth: 1`                                                         | `borderRadius: radius.lg`, en `badgeLocked` usar `borderWidth: floatingBorder` y en `badgeUnlocked` mantener borde `colors.primary` o `elevation.soft`. |

_(Donde `const floatingBorder = scheme === 'dark' ? StyleSheet.hairlineWidth : 0;`)._

---

### 3.2 y 3.4. Disciplina tipográfica y una sola cifra protagonista por pantalla

El Sistema de Diseño (§8) establece que **Poppins** construye la interfaz y **Fredoka One** (`brandDisplay*`, `brandTitle`, `brandLabel`) se usa con disciplina para dar la firma de marca sin saturar.

Así queda la matriz completa de jerarquía tipográfica en toda la app:

| Pantalla                       | Superficie / Cifra protagonista (en `brandDisplaySm`)                                                                                             | Títulos de pantalla (`Poppins`)                                                     | Por qué ordena el ojo                                                                                                                                                                       |
| :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Inicio (`OverviewScreen`)**  | Porcentaje de progreso diario (`progressPercent` en `type.brandDisplaySm`, `colors.primary`) y título vacío de `TodayPlanCard` (`brandDisplaySm`) | Fecha y `ScreenIntro` en `type.headlineSm`                                          | Ya implementado; el ojo va primero al plan marino y luego al `%` en Fredoka.                                                                                                                |
| **Chat (`ChatScreen`)**        | Saludo en la portada vacía (`chat.hello` en `type.brandDisplaySm`, `colors.onHeroSurface`)                                                        | Nombre `"Sui"` en `SuiDock` (`type.titleSm`)                                        | En el vacío, la portada habla con la misma voz que Inicio; en el hilo, manda el texto de la conversación.                                                                                   |
| **Hábitos (`HabitsScreen`)**   | Porcentaje de hoy en `todayCard` (`percentText` en `type.brandDisplaySm`, `colors.secondary`)                                                     | `ScreenIntro` en `type.headlineSm`                                                  | Ya implementado; el círculo de porcentaje en salvia es la única cifra expresiva.                                                                                                            |
| **Progreso (`SummaryScreen`)** | Cumplimiento de hoy en `todayCard` (`todayRate` pasa de `headlineLg` a `type.brandDisplaySm`, `colors.primary`)                                   | Nivel en `LevelCard` (`type.brandTitle`) y `StatBox` (`type.headlineSm` en Poppins) | Resuelve el choque actual en Progreso: `todayRate` pasa a ser la única cifra porcentual en display de marca, mientras las 4 cajitas de métricas (`StatBox`) quedan subordinadas en Poppins. |
| **Metas (`GoalsScreen`)**      | Conteo de metas activas en `summaryCard` (o mantener las 3 cifras parejas en `titleLg` subordinadas a las tarjetas)                               | `ScreenIntro` en `type.headlineSm`                                                  | Evita que tres números compitan en display uno al lado del otro.                                                                                                                            |

---

### 3.3. Diálogos propios en lugar de los del sistema

- **Verificación:** Como se documentó en §0.1, esta idea **ya se completó** mediante `apps/mobile/src/shared/ui/ActionSheet.tsx` y `ConfirmModal.tsx` tanto en `GoalsScreen` como en `HabitsScreen`.
- En el **Corte 3** únicamente se verifica que ningún flujo nuevo introduzca `Alert.alert` y que `npm run check` mantenga los tests de `ActionSheet.test.tsx`, `GoalsScreen.test.tsx` y `HabitsScreen.test.tsx` en verde.

---

## 4. Diccionario completo de i18n (ES / EN)

Todas las claves viven en `apps/mobile/src/shared/i18n/messages/chat.ts`. Se cuidó que ninguna traducción en inglés supere el ancho de una celda de la grilla 2×2 a `375 dp` (y a `<= 340 dp` la grilla cae a 1 columna).

```ts
// Claves actualizadas (Corte 1)
// ES:
'chat.hello': '¿En qué avanzamos hoy?',
'chat.empty':
  'Cuéntame una idea o una meta grande y la partimos en 3 a 5 pasos cortos para enfocar el primero hoy.',
'chat.inputPlaceholder': 'Escribe una idea, una meta o qué te frena…',

// EN:
'chat.hello': 'What shall we move forward today?',
'chat.empty':
  'Share an idea or a big goal and we’ll break it into 3–5 small steps so you can focus on the first one today.',
'chat.inputPlaceholder': 'Write an idea, a goal, or what’s blocking you…',

// Claves nuevas para la portada 2×2 y separadores de día (Corte 2)
// ES:
'chat.quick.ideaDesc': 'Bajar una idea a 3–5 pasos',
'chat.quick.splitDesc': 'Partir una meta en hitos cortos',
'chat.quick.planDesc': 'Elegir por dónde empezar hoy',
'chat.quick.nowDesc': 'Un avance corto de hasta 20 min',
'chat.quick.goalsDesc': 'Ver qué meta necesita foco',
'chat.quick.habitDesc': 'Volver sin culpa con algo simple',
'chat.day.today': 'Hoy',
'chat.day.yesterday': 'Ayer',

// EN:
'chat.quick.ideaDesc': 'Turn an idea into 3–5 steps',
'chat.quick.splitDesc': 'Split a goal into short milestones',
'chat.quick.planDesc': 'Choose where to start today',
'chat.quick.nowDesc': 'A quick step of up to 20 min',
'chat.quick.goalsDesc': 'See which goal needs focus',
'chat.quick.habitDesc': 'Restart gently with one small step',
'chat.day.today': 'Today',
'chat.day.yesterday': 'Yesterday',

// Clave nueva para volver al final del hilo (Corte 3)
// ES:
'chat.jumpToEnd': 'Ir al final',
// EN:
'chat.jumpToEnd': 'Jump to bottom',
```

---

## 5. Matriz de impacto en los tests actuales

Uno de los mayores beneficios de solidificar contra el código es saber de antemano qué tests unitarios existentes van a reclamar cuando se implemente cada corte y por qué:

| Archivo de test                 | Qué asume hoy el test                                                                                                                                   | Cómo se actualiza en su corte                                                                                                                                                                                                   |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ChatPresence.test.tsx:247-252` | Espera que `headerTitle().props` sea estático: `{ presence: 'resting', speakSignal: 0, label: null, animated: false }` incluso mientras llega un chunk. | **Corte 1:** actualizar el test para verificar que al llegar el primer chunk (`'Hola'`) `headerTitle().props.presence` pasa a `'speaking'` y `speakSignal` sube a `1`, y que en espera lenta pasa a `'reading'` / `'thinking'`. |
| `ChatPresence.test.tsx:373-394` | Verifica que los 4 botones `chat.quick.*` rellenan el borrador en el estado vacío y que siguen visibles cuando el stream termina.                       | **Corte 1:** sumar una aserción de que cuando `messages.length > 0` y `input().onChangeText('Escribiendo')` tiene texto, `queryByText('chat.quick.plan')` es `null` (sugerencia oculta al escribir).                            |
| `ChatInput.test.tsx:93-105`     | `it('muestra el contador sobre 1000')` renderiza `text="hola"` y busca `getByText('4/1000')`.                                                           | **Corte 1:** cambiar a verificar que con `text="hola"` `queryByText('4/1000')` es `null`, y que con `text={'a'.repeat(900)}` aparece `'900/1000'` (y en `'flame'` a los 950).                                                   |
| `ChatMessage.test.tsx:114`      | En `mientras llega el stream muestra detener en vez de copiar`, verifica `expect(jest.mocked(SuiAvatar).mock.calls.at(-1)?.[0]).toEqual({ size: 36 })`. | **Corte 2:** al eliminar el avatar repetido por mensaje, actualizar la aserción a `expect(SuiAvatar).not.toHaveBeenCalled()`, verificando que el mensaje de Sui con texto sólo pinta el contenido y el `StreamingCursor`.       |
| `CalendarScreen.test.tsx`       | Verifica el render del mes y el detalle del día.                                                                                                        | **Corte 3:** compatible; los cambios son de estilos (`elevation.soft`) y capitalización de la primera letra.                                                                                                                    |

---

## 6. Plan de ejecución en 3 cortes y prompts listos

### Corte 1 — Barato y visible (Presencia en el dock, copy del plan, composer y sugerencias)

- **Archivos que toca:**
  1. `apps/mobile/src/features/chat/screens/ChatScreen.tsx`
  2. `apps/mobile/src/features/chat/components/ChatInput.tsx`
  3. `apps/mobile/src/shared/i18n/messages/chat.ts`
  4. `apps/mobile/src/features/chat/screens/__tests__/ChatPresence.test.tsx`
  5. `apps/mobile/src/features/chat/components/__tests__/ChatInput.test.tsx`

#### Prompt listo para ejecutar el Corte 1

```text
Repo Sui (apps/mobile). Leé AGENTS.md y docs/product/PULIDO_UI_UX_SOLIDIFICADO.md. Implementá ÚNICAMENTE el Corte 1 de ese documento (ideas 2.1, 2.2, 2.5 y 2.6). Comentarios en español con voseo nica, cero groserías. Sin dependencias nuevas. Sin tocar archivos fuera de features/chat y shared/i18n/messages/chat.ts.

1) En features/chat/screens/ChatScreen.tsx:
   - Importá y conectá `useSuiPresence` pasándole `streamingMessage: activeMessage`, `lastAssistant: messages.find((m) => m.id === lastAssistantId)`, `waitingPhase` (si `phase !== 'thinking'` es `null`; si el label activo para `streamingId` es `'chat.activity.goals'` o `'chat.activity.habits'` es `'remembering'`; si no, `'thinking'`), `overlayVisible` y `draft`.
   - En `headerTitle`, pasá a `<SuiDock presence={presence} speakSignal={speakSignal} label={presenceLabel} />` (quitá `animated={false}` y los valores fijos).
   - En `quickRow` (la fila horizontal de sugerencias cuando `messages.length > 0`), agregá la condición `&& draft.trim().length === 0` para que se esconda apenas la persona empiece a escribir o toque una sugerencia.

2) En features/chat/components/ChatInput.tsx:
   - Exportá `COUNTER_VISIBLE_AT = 900`. Renderizá el `<Text>` del contador `{text.length}/1000` SÓLO cuando `text.length >= COUNTER_VISIBLE_AT` (mantené `nearLimit = text.length >= 950` con `colors.flame`).
   - En `sendButton`: cuando está listo para enviar (`!sendDisabled && !isStopping`), usá `backgroundColor: colors.flame` y el ícono en `colors.onFlame`. Cuando está deshabilitado (`sendDisabled`), mantené `colors.surfaceContainerHighest` con `colors.onSurfaceVariant`. Cuando está en streaming (`isStopping`), mantené `colors.primary` con `colors.onPrimary`.

3) En shared/i18n/messages/chat.ts:
   - Actualizá `chat.hello`, `chat.empty` y `chat.inputPlaceholder` en `es` y `en` con los textos exactos de la sección 4 de docs/product/PULIDO_UI_UX_SOLIDIFICADO.md.

4) Actualizá `ChatPresence.test.tsx` y `ChatInput.test.tsx` según la sección 5 del documento. Corré `npx prettier --write` sólo sobre los archivos tocados y verificá `npm run check` en verde.
```

---

### Corte 2 — El que se nota (Portada del chat, grilla 2×2 y adiós al avatar repetido)

- **Archivos que toca:**
  1. `apps/mobile/src/features/chat/screens/ChatScreen.tsx`
  2. `apps/mobile/src/features/chat/components/ChatMessage.tsx`
  3. `apps/mobile/src/shared/i18n/messages/chat.ts`
  4. `apps/mobile/src/features/chat/components/__tests__/ChatMessage.test.tsx`
  5. `apps/mobile/src/features/chat/components/__tests__/ChatAppearance.test.tsx`
  6. `apps/mobile/src/features/chat/screens/__tests__/ChatPresence.test.tsx`

#### Prompt listo para ejecutar el Corte 2

```text
Repo Sui (apps/mobile). Leé AGENTS.md y docs/product/PULIDO_UI_UX_SOLIDIFICADO.md. Implementá ÚNICAMENTE el Corte 2 (ideas 2.3 y 2.4). Comentarios en español con voseo nica. Sin dependencias nuevas.

1) En shared/i18n/messages/chat.ts:
   - Agregá en `es` y `en` las claves `chat.quick.ideaDesc`, `chat.quick.splitDesc`, `chat.quick.planDesc`, `chat.quick.nowDesc`, `chat.quick.goalsDesc`, `chat.quick.habitDesc`, `chat.day.today` y `chat.day.yesterday` según la sección 4 de docs/product/PULIDO_UI_UX_SOLIDIFICADO.md.

2) En features/chat/screens/ChatScreen.tsx:
   - En el estado vacío (`messages.length === 0`), armá la portada dentro del `ScrollView`:
     - Contenedor relativo con `<SuiMist />` detrás de la tarjeta de portada (`heroSurface`, `radius.xl`, `...elevation.soft`, `padding: SPACING.lg`).
     - Adentro de la tarjeta: `<SuiAnimatedMark size={56} pose={POSES[presence]} speakSignal={speakSignal} />`, título `t('chat.hello')` en `type.brandDisplaySm` (`colors.onHeroSurface`) y subtítulo `t('chat.empty')` en `type.bodyMd` (`colors.onHeroSurfaceVariant`).
     - Mientras `messages.length === 0`, evitá duplicar dos mascotas animadas: pasale `showAvatar={messages.length > 0}` a `SuiDock` (o mostrá el título en el header cuando está vacío y el avatar de 36 dp en `SuiDock` cuando `messages.length > 0`).
     - Debajo de la tarjeta de portada, renderizá la grilla 2×2 de 4 tarjetas exactas (`emptySuggestions`: 4 ítems tanto si `chatPlanProposalsEnabled` es `true` como si es `false`), con icono (`Ionicons`), título (`type.labelLg`) y descripción (`type.bodySm`), cayendo a 1 columna si `useWindowDimensions().width <= 340`. Tocar una tarjeta sigue rellenando `draft` y enfocando el input sin autoenviar.
   - En la `FlatList` de mensajes, agregá el separador de día sobrio (`testID="chat-day-separator"`, `type.labelXs`, `colors.onSurfaceVariant`, centrado, sin caja) cuando `item.createdAt > 0` y cambia el `localDateKey` respecto al mensaje anterior (`Hoy`, `Ayer` o `formatDate`).

3) En features/chat/components/ChatMessage.tsx:
   - Quitá `userTime` de la burbuja del usuario.
   - En los mensajes de Sui: mientras `showWaiting` sea `true` (`active && message.content.length === 0`), conservá `<ChatThinking />` + `<Text accessibilityLiveRegion="polite">{waitingText ?? t('chat.activity.waiting')}</Text>`. Cuando `showWaiting` sea `false`, quitá `<SuiAvatar size={36} />`, `botAuthor` y `botTime`, dejando el contenido a todo el ancho (`testID="chat-assistant-content"`) y las acciones del último mensaje.

4) Actualizá los tests correspondientes en `ChatMessage.test.tsx`, `ChatAppearance.test.tsx` y `ChatPresence.test.tsx`. Formateá con Prettier sólo los archivos tocados y verificá `npm run check` en verde.
```

---

### Corte 3 — Coherencia («Ir al final», header con icono y cierre de «Atardecer» en Agenda y Progreso)

- **Archivos que toca:**
  1. `apps/mobile/src/features/chat/screens/ChatScreen.tsx`
  2. `apps/mobile/src/shared/i18n/messages/chat.ts`
  3. `apps/mobile/src/features/calendar/screens/CalendarScreen.tsx`
  4. `apps/mobile/src/features/home/screens/OverviewScreen.tsx`
  5. `apps/mobile/src/features/home/screens/SummaryScreen.tsx`
  6. `apps/mobile/src/features/home/components/LevelCard.tsx`
  7. `apps/mobile/src/features/home/components/WeeklyChart.tsx`
  8. `apps/mobile/src/features/home/components/AchievementGrid.tsx`

#### Prompt listo para ejecutar el Corte 3

```text
Repo Sui (apps/mobile). Leé AGENTS.md y docs/product/PULIDO_UI_UX_SOLIDIFICADO.md. Implementá ÚNICAMENTE el Corte 3 (ideas 2.7, 2.8, 3.1, 3.2 y 3.4). Comentarios en español con voseo nica. Sin dependencias nuevas.

1) En features/chat/screens/ChatScreen.tsx y shared/i18n/messages/chat.ts:
   - Agregá la clave `chat.jumpToEnd` (`'Ir al final'` / `'Jump to bottom'`).
   - Sincronizá `followEnd.current` con un estado booleano `awayFromEnd` que sólo dispare `setState` cuando cambie de valor. Cuando `messages.length > 0 && awayFromEnd`, mostrá la píldora flotante `testID="chat-jump-to-end"` (`backgroundColor: colors.surface`, `borderRadius: radius.full`, `...elevation.floating`, hairline en oscuro, ícono `arrow-down` de 16 dp en `colors.primary` + `t('chat.jumpToEnd')`). Al tocarla, poné `followEnd` en `true`, `awayFromEnd` en `false` y llamá `listRef.current?.scrollToEnd({ animated: false })`.
   - En `headerRight`, reemplazá el `<Text>{t('chat.clear')}</Text>` por un botón de 44×44 dp con `<Ionicons name="trash-outline" size={20} color={theme.colors.onSurfaceVariant} />`, conservando `onPress={confirmClear}`, `accessibilityRole="button"` y `accessibilityLabel={t('chat.clearTitle')}`.

2) En features/calendar/screens/CalendarScreen.tsx:
   - Pasá `calendarCard`, `ghostRow` y `dayRow` a `...elevation.soft` y `borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0`.
   - Quitá `textTransform: 'capitalize'` de `monthTitle` y `detailTitle`, y capitalizá sólo el primer carácter en código para evitar `"Octubre De 2026"`.

3) En features/home/screens/OverviewScreen.tsx:
   - Pasá `firstRunCard` y `timelineRow` a `...elevation.soft` y `borderWidth: scheme === 'dark' ? StyleSheet.hairlineWidth : 0`.

4) En features/home/screens/SummaryScreen.tsx, LevelCard.tsx, WeeklyChart.tsx y AchievementGrid.tsx:
   - En `SummaryScreen.tsx`, agregá `width: '100%', maxWidth: SCREEN_MAX_CONTENT_WIDTH, alignSelf: 'center'` en `content`; pasá `insightCard`, `todayCard` y `StatBox` a `radius.xl` / `radius.lg` con `...elevation.soft` y hairline en oscuro; cambiá `todayRate` a `...type.brandDisplaySm`.
   - En `LevelCard.tsx`, usá `radius.xl`, `...elevation.soft`, hairline en oscuro, y consultá `useReduceMotion` para no correr `Animated.timing` si la reducción de movimiento está activa.
   - En `WeeklyChart.tsx` y `AchievementGrid.tsx`, reemplazá los radios literales (`16`, `18`) por `radius.xl` / `radius.lg` y aplicá `...elevation.soft` + hairline en oscuro.

5) Corré `npx prettier --write` sobre los archivos tocados y verificá `npm run check` en verde.
```

---

## 7. Checklist de validación en Android físico

Al terminar cada corte y antes de volcar cambios al Sistema de Diseño canónico (`DESIGN_SYSTEM.md`):

1. **Modo claro y modo oscuro:** comprobar que la bruma `SuiMist`, la tarjeta `heroSurface` de la portada del chat y las tarjetas con `elevation.soft` mantienen contraste limpio en ambos esquemas.
2. **Reduce Motion del sistema activado:** comprobar que `SuiAnimatedMark` (tanto en la portada de 56 dp como en el dock de 36 dp) cambia de pose (`idle`, `listen`, `think`, `read`, `concern`) de forma instantánea y expresiva sin correr loops en segundo plano.
3. **Idioma ES y EN + Fuente grande (`FONT_SCALE_MAP.large`):** revisar que la grilla 2×2 de la portada no corte palabras y que a `<= 340 dp` caiga a 1 columna vertical.
4. **Streaming real largo:** subir el scroll a mitad de una respuesta larga de Sui, verificar que el autoscroll se detiene sin tirones, que aparece la píldora flotante «Ir al final» con `elevation.floating`, y que al tocarla baja suavemente y retoma el seguimiento.
