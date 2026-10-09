# Sui vivo en el tab central

- **Estado:** plan aprobado para implementar, no implementado
- **Tipo:** especificación ejecutable para Codex / agente futuro
- **Alcance:** botón central de Sui en la barra inferior
- **Fuera de alcance:** Lottie, Reanimated, Skia, morph de paths, GIF final, badge de notificaciones

## 1. CONTEXTO

El botón central de Sui hoy es estático: un `SuiMark` dentro de un orbe. Cumple como acceso al Chat, pero se siente muerto frente a la promesa de Sui como compañero vivo.

Este plan lo convierte en una identidad animada que respira, guiña, piensa y celebra, sin cambiar su comportamiento: sigue abriendo el Chat con el mismo toque, háptico y accesibilidad.

Alcance MVP para el hackathon:

- `idle`: respiración sutil en loop + halo suave
- `wink`: squash + guiño al tocar, sin frenar la navegación
- `thinking`: conectado al streaming real del Chat
- `celebrate`: salto breve ante logro real (meta, hábito, hito, día perfecto)

Lo que queda fuera del MVP: punto de notificación o badge, sonidos, morph real del blob, personalidades, telemetría.

## 2. DECISIÓN TÉCNICA

- `react-native-svg` (ya en `15.15.4`) + `Animated` built-in de React Native.
- Cero dependencias nuevas: nada de Lottie, Reanimated, Skia ni `expo-av`.
- Cero rebuild nativo: todo es JS + SVG empaquetado con `require`.
- Compatible con EAS Update / OTA mientras no cambie `runtimeVersion` ni plugins.
- `SuiMark` actual queda como fallback estático y como rollback trivial.

## 3. ARQUITECTURA

### `SuiAnimatedMark`

Componente autocontenido y memoizado que vive en `src/shared/ui`. Su única responsabilidad es verse vivo y reflejar el ánimo. No navega, no dispara hápticos, no decide rutas.

```text
MainTabBar (Pressable intacto)
└── SuiAnimatedMark (pointerEvents="none")
    ├── pose: qué cara se muestra
    └── motion: cómo se mueve esa cara
```

Separación obligatoria:

- **Pose:** qué ojos y boca se dibujan (`eyesIdle`, `eyesWink`, `eyesThinking`, `eyesHappy`, `mouthIdle`, `mouthHappy`, `celebrateAccents`). Cambiar pose no reinicia loops.
- **Motion:** `Animated.Value` en `useRef` (`breathe`, `bob`, `squash`, `halo`). Sólo `transform` y `opacity` con `useNativeDriver` (en web `false`, como hace `SuiLoader`).

### `useSuiMood` o equivalente

Hook interno del componente (archivo propio sólo si crece). Resuelve el ánimo sin que `MainTabBar` se entere:

- suscribe `useChatStore((s) => s.streamingId)` como primitivo. Nunca `messages` ni tokens: eso re-renderizaría la tab por cada chunk.
- escucha `appEventBus` para `celebrate` y limpia el listener al desmontar.
- recibe señal explícita de toque desde `MainTabBar` (ver §7). No adivina el toque con observadores ocultos.
- expone `base: 'idle' | 'thinking'`, `overlay: 'celebrate' | null`, `flash: 'wink' | null`.

### Reduce Motion y AppState

- `useReduceMotion()` existente manda: si es `true` (o `null` mientras se resuelve), cero loops y se dibuja `SuiMark` estático. El cambio de expresión (p. ej. ojos felices) sí se permite porque no es movimiento.
- En `AppState background` se paran loops y se congela en `idle` estático. En `foreground` se retoma según `base` real.
- Todo loop, `setTimeout` y suscripción lleva cleanup en el `return` del efecto, con guardia `finished` para no revivir animaciones después de desmontar.

## 4. STATE MACHINE

Capas, no estados planos. Nunca dos animaciones peleando el mismo `Animated.Value`.

```text
base: idle | thinking        (persistente, manda streamingId)
overlay: celebrate | null    (transitorio ~1.5-2s, prioridad alta)
flash: wink | null           (transitorio 500-800ms, prioridad baja)
```

Prioridades:

1. `celebrate` pisa `wink`, no pisa `base`: la cara se vuelve feliz y hay salto, pero si `thinking` sigue activo el `bob` de fondo se conserva tenue.
2. `wink` sólo existe si `base == idle` y `overlay == null`.
3. `thinking` pisa `idle`: al llegar `streamingId !== null` se frena `breathe` y arranca `bob`.

Reglas de borde:

- Tap durante `thinking`: se navega al Chat igual, no hay `wink`. El toque no interrumpe el stream.
- Tap durante `celebrate`: se navega igual, no se dispara `wink` ni se encola nada.
- `celebrate` mientras `thinking`: se muestra overlay feliz 1.5-2s y al terminar se vuelve a `thinking` si `streamingId` sigue distinto de `null`, si no a `idle`.
- Celebraciones consecutivas: se reinicia el timer (se extiende el overlay), no se encola una fila. Dos logros seguidos alargan la fiesta, no arman dos fiestas.
- Desmontaje o background: se cancela todo y no se deja `setState` pendiente.

## 5. MOTION SPEC

Base de tiempos: `MOTION.breathe 1800ms`, `MD3_MOTION standard 300ms`, `short 100-200ms`. Easing estándar o desacelerado. Todo por `Animated.View`; nada de animar props SVG con native driver.

### `idle`

- Pose neutra con sonrisa leve.
- `scale 1 -> 1.03`, `translateY 0 -> -1dp`, `halo opacity 0.14 -> 0.20`.
- Duración `1800ms`, `Easing.inOut`, loop espejo.
- Entrada `fade 300ms`, salida parada suave sin salto.

### `wink` / tap

- `squash`: `scaleX 1.08`, `scaleY 0.90` en `120ms out`, vuelta en `180ms`.
- Ojo en guiño por swap de capa, halo `0.20 -> 0.28` y vuelve.
- Una sola vez, 500-800ms total. La navegación no espera: el Pressable navega de inmediato.

### `thinking`

- Pose de pensamiento (ojos puntos o mirada arriba).
- `bob translateY 0 -> -3dp` en `900ms`, loop espejo, más `squash` leve `1.02`.
- Halo `0.18 -> 0.24`.
- Entrada y salida `250ms`. Al terminar el stream, vuelta a `idle` sin parpadeo.

### `celebrate`

- Pose feliz + `celebrateAccents` (destellos o brazos, según entregue diseño).
- Salto `translateY 0 -> -6dp` + `squash 1.12 / 0.92` en `350ms` con desacelerado, halo `opacity 0.35 + scale 1.2`.
- Una sola vez, 1.5-2s. Salida `300ms` hacia el `base` que corresponda.

## 6. ASSETS

Identidad propia de Sui. La referencia blob externa sirve para estudiar movimiento (respiración, squash, tiempos), no para copiar su dibujo.

Lo que debe entregar diseño:

- `viewBox 0 0 64 64` en todos los archivos, fondo transparente, padding interno de 6dp, cuerpo del blob centrado en ~40dp.
- Cuerpo compartido + capas de cara. Nombres de grupos sugeridos si entrega un solo SVG:

```text
body
halo (o se dibuja por código con View, preferido)
eyesIdle
eyesWink
eyesThinking
eyesHappy
mouthIdle
mouthHappy
celebrateAccents
```

- Si entrega poses sueltas, que sean 4 con la misma geometría de cuerpo: `sui-idle.svg`, `sui-wink.svg`, `sui-thinking.svg`, `sui-celebrate.svg`. Misma caja, mismo centro, mismo grosor de trazo (mínimo 2.5px a 64dp).
- Colores por tokens del tema, no hex fijo: cuerpo sobre `colors.primary`, cara en tono inverso legible, halo en `colors.primaryContainer` con opacidad por código. Debe leerse en claro y oscuro.
- Restricciones para `react-native-svg` sin transformer: sólo `Path`, `Circle`, `Ellipse` y `G`; `fill` sólido; nada de `<style>`, filtros, máscaras, gradientes complejos, texto ni imágenes embebidas. Paths con coordenadas absolutas y decimales cortos. Así Codex pasa los nodos a JSX a mano sin conversor.

## 7. AJUSTES IMPORTANTES ACORDADOS

- El `wink` necesita señal explícita desde `MainTabBar`. No se oculta la detección del toque dentro del componente animado: el `Pressable` sigue siendo el dueño del gesto.
- Preferir prop tipo `winkSignal` o `pressed` (contador o booleano que cambia al tocar) antes que `forwardRef` imperativo. El componente observa el cambio y dispara el `flash`.
- Usar `Animated.View` para `transform` y `opacity`. No depender de native driver para props internas de SVG (ojos, boca): esas cambian por swap de capas, no por animación de atributos.
- Blink automático no va en Fase 1. Queda como polish de Fase 3 y sólo si los timers siguen estables en Android real.
- `Pressable`, `testID="assistant-tab-button"`, `accessibilityLabel`, `accessibilityHint`, navegación a `Chat` y háptico actual quedan intactos. La animación lleva `pointerEvents="none"`.

## 8. FASES

### Fase 1: idle + wink en tab

- `SuiAnimatedMark` con `breathe` + halo + `winkSignal` + fallback estático.
- Integración visual mínima en `MainTabBar` (orb 52 a 56-58dp, halo a 64dp).
- Reduce Motion funcionando.
- No avanzar hasta validar en Android real.

### Fase 2: thinking conectado a `streamingId`

- Suscripción mínima al store, pose de pensamiento con `bob`, retorno limpio a `idle`.
- Sin tocar `messages` ni el transporte SSE.

### Fase 3: celebrate + polish

- Overlay vía `appEventBus`, prioridades y races, `AppState background/foreground`.
- Blink automático sólo si sigue valiendo la pena tras probar Fase 1 y 2 en teléfono.

Cada fase se prueba y se revierte por separado con su propio flag.

## 9. ARCHIVOS PROBABLES

Crear:

- `apps/mobile/src/shared/ui/SuiAnimatedMark.tsx`
- `apps/mobile/src/shared/ui/__tests__/SuiAnimatedMark.test.tsx`

Tocar mínimo:

- `apps/mobile/src/application/navigation/TabNavigator.tsx` (sólo el hijo del botón central)

Opcional:

- `apps/mobile/src/shared/ui/motion/useSuiMood.ts` (si el hook crece en Fase 3)

Leer antes de tocar nada:

- `apps/mobile/src/features/chat/store/useChatStore.ts`
- `apps/mobile/src/shared/events/appEventBus.ts`
- `apps/mobile/src/shared/ui/motion/useReduceMotion.ts`
- `apps/mobile/src/shared/ui/motion/motionTokens.ts`
- `apps/mobile/src/shared/ui/SuiMark.tsx`
- `apps/mobile/src/shared/theme/tokens.ts`

No tocar: navegación estructural, `mainTabs.ts`, `packages/contracts`, `apps/functions`, `shared/infrastructure/notifications.ts`.

## 10. TESTS

Mínimo por fase:

- `idle`: renderiza, respira sin crashear, halo presente.
- `wink`: al cambiar `winkSignal` muestra guiño 500-800ms y vuelve a `idle`.
- `thinking`: con `streamingId` muestra pose de pensamiento; con `null` vuelve a `idle`.
- `celebrate`: al emitir el evento muestra overlay feliz ~2s y vuelve al `base` correcto.
- Races: `celebrate` durante `thinking`; tap durante `celebrate` navega sin `wink` doble; celebraciones seguidas reinician, no encolan.
- Reduce Motion: con `true` se dibuja `SuiMark` estático y no hay loops.
- Cleanup: desmontar corta loops, timers y listeners sin warnings.
- Navegación y a11y: `testID`, `accessibilityLabel` y `navigate('Chat')` intactos.

## 11. QA EN TELÉFONO

- Claro y oscuro, 320dp y 430dp, sin clipping de la barra ni invasión del safe-area.
- `idle` 30-60s: se siente vivo, no inquieto, sin jank al cambiar de tab.
- Tap: guiño + háptico + abre el Chat sin lag perceptible.
- Chat real con streaming: entra a `thinking` y vuelve a `idle` al terminar.
- Completar hábito, meta e hito: dispara `celebrate` y vuelve al estado correcto.
- Background 10s y vuelta a foreground: retoma sin loops colgados.
- Rendimiento visual: sin calentamiento ni caída de frames; comparar contra el estático si hay duda.

## 12. ROLLBACK

- `SuiMark` actual queda como fallback permanente detrás de un kill-switch simple (p. ej. `enabled={false}` o `forceStatic` en `MainTabBar`).
- Cada fase lleva su flag (`animated`, `thinkingEnabled`, `celebrateEnabled`): revertir es apagar el flag, una línea.
- Si algo falla antes del hackathon, la rama estable con el botón estático sigue siendo el respaldo para la demo. Nada de esta especificación exige migración ni cambio nativo.

## 13. CRITERIOS DE ACEPTACIÓN

- Sui se siente vivo incluso en `idle`.
- El tap no retrasa la navegación al Chat.
- `thinking` refleja el streaming real, no un temporizador inventado.
- `celebrate` no rompe `thinking` ni `idle` y no deja timers colgados.
- Reduce Motion muestra el estático y no anima.
- No hay loops, timers ni listeners colgados al desmontar o ir a background.
- Cero dependencias nuevas y cero rebuild nativo.
- `npm run check` verde (o al menos lint + typecheck + tests del área).

## INSTRUCCIONES PARA EL PRÓXIMO AGENTE

- Empezá leyendo este archivo completo antes de mirar código.
- Inspeccioná el estado actual del repo (`TabNavigator.tsx`, `useChatStore.ts`, `appEventBus.ts`, `useReduceMotion.ts`, `SuiMark.tsx`) antes de tocar nada.
- Implementá sólo Fase 1 primero: `idle` + `wink` + fallback.
- No avances a Fase 2 hasta que Fase 1 esté revisada en Android real.
- No avances a Fase 3 hasta que `thinking` esté estable con streaming real.
- No hagas commit ni push salvo instrucción explícita.
- Si dudás entre animación linda y estabilidad, elegí estabilidad: el hackathon premia demo sin caídas.
