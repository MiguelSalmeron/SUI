# Personalidad de Sui — la mascota que reacciona

- **Estado:** idea solidificada + contrato de calidez. B1 y B2 implementadas (sin commit la segunda).
- **Creado:** 27 de noviembre de 2026.
- **Fuentes canónicas que respeta:** [PRD](PRD.md), [Sistema de diseño](DESIGN_SYSTEM.md), [Chat vivo](CHAT_VIVO.md) y [Pulido de UI/UX](PULIDO_UI_UX.md).
- **Plan por fases:** `~/.commandcode/plans/sui-mascota-calidez.md` (presencia → memoria → rituales → reciprocidad → QA).

La idea de partida, en palabras del dueño:

> «La burbuja azul con ojos tipo Grok, que haga animación al lado de la burbuja, con animación de pensamiento, reacciones y expresiones distintas. Agregarle personalidad.»

Esto no es «más animaciones». Es pasar de una mascota **que existe** a una mascota
**que está atenta**. Buena parte del trabajo ya está hecho: hoy `SuiAnimatedMark`
respira, parpadea, mira y tiene siete poses; lo que falta es que esas poses se
enciendan con la vida real de la app y que la criatura tenga algo que decir al
lado de la burbuja.

---

## 1. Diagnóstico: qué hay hoy, verificado en código

| Pieza                       | Estado real                                                                                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SuiMark.tsx` / `SuiAvatar` | Burbuja con dos ojos en forma de píldora. Sin boca. Capas `body`/`eyes` separadas para animar la mirada.                                                                                 |
| `SuiMark.tsx` poses         | `idle`, `wink`, `think`, `read`, `listen`, `speak`, `warm`, `concern`. Todas salen de geometría existente (escala y traslación).                                                         |
| `SuiAnimatedMark.tsx`       | Respira (1800 ms), parpadeo autónomo 4–7 s, mirada con jitter, guiño por señal, barrido de lectura, asentimiento en `warm`, rebote en `speak`. Gated por `AppState` y `useReduceMotion`. |
| `useSuiPresence.ts`         | Deriva 7 estados desde el store y la pantalla. El limitador de `speak` a 110 ms ya existe.                                                                                               |
| `SuiDock.tsx`               | Pinta la mascota de 36 dp en el header con nombre y rótulo.                                                                                                                              |
| `SuiBubble.tsx` (Inicio)    | Burbuja contextual con avatar de 32 dp **estático** (`pose` sólo `idle` o `warm`).                                                                                                       |
| `appEventBus`               | Emite `goalCompleted`, `habitCompleted`, `milestoneCompleted` y `perfectDayReached`. Nadie los usa para hacer reaccionar a Sui.                                                          |
| Cabecera del dock           | Al lado de la burbuja sólo hay texto fijo (`chat.thinking`, `chat.remembering`). No hay reacción variable ni micro-historia.                                                             |

**El hueco, en una frase:** Sui tiene cara para siete estados, pero sólo la usa en
el header del chat; en Inicio está dormida y nunca festeja ni reacciona a lo que
la persona acaba de lograr.

---

## 2. Contrato de calidez

Estas reglas salen de `CHAT_VIVO.md` §2 y §6, y de `PULIDO_UI_UX.md` §1. Además,
«que el usuario se encariñe» puede degenerar en diseño manipulador, y este
producto convive con salud emocional; por eso el contrato incluye lo que Sui
**nunca** dice ni hace.

### Lo que Sui nunca hace

1. Dice que lo abandonaste, que está triste o que lo lastimaste.
2. Pide atención, insinúa soledad o cobra la ausencia.
3. Castiga una racha rota con drama.
4. Usa recompensa variable tipo casino.
5. Finge ser humana ni pide datos que no necesita.
6. Manda push extra «por vínculo»: el vínculo vive dentro de la app.
7. Se «ofende» si lo apagás; apagarlo es neutro y Sui sigue igual al volver.

Sui **sí** nota, recuerda poco y honesto, celebra breve, calla a tiempo y es
cálida sin cursilería: voseo nica suave, cero almíbar.

### Implementado en B1

- Poses nuevas `curious`, `cheer`, `nod` y `shy`, sólo con escala y traslación.
- `shared/sui/reactions.ts` (puro): evento de logro → pose + copy, con cooldown de
  4 s y guarda de streaming.
- `shared/sui/suiMoodStore.ts`: ánimo efímero de 1.2 s que se apaga solo.
- `shared/events/useSuiReactions.ts`: escucha el bus existente sin duplicar efectos.
- `SuiBubble` deja de ser estática: gesto, haptic ligero y frase de reacción.
- Switch «Sui reacciona a tus logros» en Ajustes y flag
  `EXPO_PUBLIC_SUI_PERSONALITY_DISABLED` para retirarlo entero.

### Implementado en B2 (memoria corta)

- `shared/sui/suiMemory.ts` (puro): recorta títulos a 40 caracteres, descarta
  memoria corrupta, olvida lo cerrado a los 14 días y elige **una** señal por
  día en este orden: regreso → «ayer cerraste» → racha.
- `shared/sui/suiMemoryStore.ts`: una sola clave (`sui-memory-v1`), tolera JSON
  roto y no escribe si la visita ya se marcó hoy.
- La burbuja de Inicio gana tres tipos: `regreso`, `memoria` y `racha`, con sus
  borradores de chat. Reusan el mismo motor de límites (3/día, descarte, quiet
  hours), así que el vínculo no abre una puerta nueva a notificaciones.
- Cerrar cuenta borra la memoria: es de la persona que se va.
- Tests: 12 casos entre `suiMemory.test.ts` y `suiMemoryStore.test.ts`.

### Implementado en B3 (rituales)

- `NightlyReportModal` deja de estar huérfano: se abre desde una tarjeta serena
  al final de Inicio, después de las 20:00.
- `useNightlyRitual` decide **si** se ofrece: una vez al día, con sujetos reales,
  y **nunca** si el recordatorio del sistema a las 21:30 ya está activo, para no
  duplicar la invitación al mismo cierre.
- Omitirla la descarta sólo por hoy (`sui-nightly-ritual-v1`), sin culpa ni
  segunda insistencia. Offline usa el resumen local del propio modal.

### Implementado en B4 (reciprocidad)

- Tocar la carita de Sui en la burbuja la despierta con un guiño y háptico
  ligero, **sin** abrir el chat: el gesto es del vínculo, no de la navegación.
- El toque vive en un control propio de 44 dp con etiqueta accesible
  («Saludar a Sui»), separado del texto que abre el chat.
- Con Reduce Motion el toque sigue existiendo, pero sin animación.

### Implementado en B4-bis (ánimo del día)

- Una pregunta con cadencia, opcional: «¿Cómo venís hoy?» con tres opciones y una
  salida («hoy no digo»). Se pregunta como mucho **cada 3 días**, y **dos «hoy
  no» seguidos la silencian 14 días**: el silencio también es una respuesta. Se
  descarta a medianoche, vive sólo en el teléfono y no se repite si ya
  respondiste.
- La regla es la del contrato: **bajón ⇒ Sui habla menos**, no más. Se acortan
  los pasos y el foco (10 min), y se callan `carga_alta` y `oportunidad`. El
  recuerdo, la racha y el cierre del día siguen disponibles.
- `toneForMood` y `survivesMood` son puros y se prueban sin montar la app.
- Cerrar cuenta borra también el ánimo: es dato personal.

### Reglas técnicas de movimiento

1. **La cara de Sui no dibuja boca.** Es decisión de marca. Toda expresión se
   hace con ojos, cuerpo, halo y el texto de al lado. Nada de sonrisas ni cejas
   dibujadas.
2. **Nada de loop decorativo nuevo.** El único loop permitido es la respiración
   de reposo, que ya existe. Todo lo demás es **reactivo** (responde a un evento)
   o **anticipatorio** (<500 ms, con causa y final claros).
3. **Ningún gesto se dispara por token.** Los chunks del SSE se limitan por
   tiempo, no por evento. El limitador de 110 ms ya es la regla.
4. **Sin Reanimated, sin dependencias nuevas.** Todo con `Animated` nativo, como
   el resto del repo.
5. **Sin locomoción.** La mascota no se mueve por la pantalla.
6. **Una sola mascota animada por pantalla.** Donde hay burbuja grande, el dock
   no repite avatar (la regla de relevo ya existe en el vacío del chat).
7. **Reduce Motion manda.** Con la preferencia activa o desconocida, Sui queda
   quieta pero legible: la expresión se ve, el movimiento no.
8. **ES/EN juntos.** Toda frase nueva entra en los dos idiomas en el mismo commit.

---

## 3. Anatomía: la burbuja con carita, al lado de la burbuja de texto

La imagen que pediste es la de Grok: una burbuja/pastilla a un lado del mensaje,
con ojos, que vive mientras el texto aparece. Eso ya existe en el chat (el dock
de 36 dp). Lo que falta es que **sea la misma criatura en Inicio y que reaccione**.

### 3.1. Composición

```text
   BURBUJA DE INICIO (hoy, estática)              PROPUESTA (reactiva)
 ┌──────────────────────────────────┐          ┌──────────────────────────────────┐
 │ ( •  • )  Traés 3 pendientes.    │          │ ( ˘ ˘ )  ¡Racha de 5 días!       │
 │  avatar 32 dp   ¿Solo 15 min?    │          │  mira + asiente   y te mira      │
 └──────────────────────────────────┘          │  ┌────────────────────────────┐  │
                                               │  │ ▁▂▃▅▇  animación al lado   │  │
                                               │  └────────────────────────────┘  │
                                               └──────────────────────────────────┘
```

- **La carita** sigue siendo `SuiAvatar`: dos ojos, sin boca.
- **La animación al lado** no es un gráfico nuevo: es un **gesto del cuerpo**
  (respiración que se acelera, asentimiento, inclinación, parpadeo doble) más,
  cuando hace falta, un **micro-eco** de 3 barras o puntos junto a la burbuja
  (sólo en estados con trabajo real: pensando / leyendo).
- **El texto** aparece con la animación de entrada de la burbuja; la cara
  acompaña, no compite.

### 3.2. Nada nuevo se dibuja: se reusa lo que existe

| Recurso             | Uso                                                                   |
| ------------------- | --------------------------------------------------------------------- |
| `SuiAvatar` (capas) | cuerpo y ojos se animan por separado: la mirada va aparte del cuerpo. |
| `SuiAnimatedMark`   | motor de respiración, parpadeo, mirada y gestos.                      |
| `SuiMist`           | bruma detrás de la burbuja grande.                                    |
| `MOTION.durations`  | todas las duraciones ya están tokenizadas.                            |
| `appEventBus`       | fuente de las reacciones (logros reales).                             |
| `useReduceMotion`   | gate único de movimiento.                                             |

---

## 4. El sistema de expresiones

Hoy hay 8 poses. Se agregan **4** que salen de la misma geometría (escala y
traslación de los grupos de ojo), sin trazados nuevos:

| Pose nueva | Cómo se construye                                                                 | Qué comunica                |
| ---------- | --------------------------------------------------------------------------------- | --------------------------- |
| `curious`  | Un ojo a escala normal y el otro en 0.7, cuerpo inclinado 1° y mirada fija arriba | «¿Ah, sí? Contame más»      |
| `cheer`    | Ambos ojos a `scaleY` 0.35 con un pequeño rebote y el halo subiendo de opacidad   | celebración breve           |
| `nod`      | Un `translateY` corto y retorno con spring `settle`                               | «dale», aprobación          |
| `shy`      | Ambos ojos a `scaleY` 0.5 y el cuerpo un poco hacia abajo                         | reconocimiento sin exagerar |

Las cuatro se distinguen **por construcción**, no por color —el mismo criterio
que ya separa `warm` de `wink`.

### 4.1. Tabla de estados extendida

Se mantiene la precedencia de `CHAT_VIVO.md` §3 y se agrega una columna de
**reacción contextual**, que sólo aplica donde hay burbuja (Inicio y vacío del
chat).

| Estado / evento         | Pose        | Cuerpo                       | Halo        | Texto al lado             |
| ----------------------- | ----------- | ---------------------------- | ----------- | ------------------------- |
| `resting`               | `idle`      | respira 1800 ms              | 0.14        | —                         |
| `listening`             | `listen`    | respira 1200 ms, te mira     | 0.18        | `chat.presence.listening` |
| `thinking`              | `think`     | **quieto** + puntos pensando | apagado     | `chat.thinking`           |
| `reading`               | `read`      | **quieto** + barrido de ojo  | apagado     | `chat.remembering`        |
| `speaking`              | `speak`     | rebote por señal (110 ms)    | 0.20        | —                         |
| `warm`                  | `warm`      | asienta (spring `settle`)    | destello    | —                         |
| `concern`               | `concern`   | **quieto**                   | apagado     | tinte `colors.error`      |
| **Meta completada**     | `cheer`     | rebote corto + halo          | sube y baja | `sui.reaction.goalDone`   |
| **Hábito completado**   | `nod`       | asiente                      | 0.18        | `sui.reaction.habitDone`  |
| **Día perfecto**        | `cheer`     | rebote + inclinación         | máximo      | `sui.reaction.perfectDay` |
| **Racha subió**         | `shy`       | baja y vuelve                | 0.16        | `sui.reaction.streak`     |
| **Escribís sin enviar** | `listening` | respira 1200 ms              | 0.18        | `chat.presence.listening` |
| **Error / crisis**      | `concern`   | quieto, sin parpadeo         | apagado     | `chat.presence.concern`   |

### 4.2. Precedencia de reacción

Cuando varias cosas coinciden, gana la de mayor prioridad y **sólo una se pinta
a la vez**:

1. Crisis / error → `concern`.
2. Celebración real (meta, hábito, día perfecto) → `cheer` / `nod`, **máximo una
   vez cada 4 s** y nunca durante streaming.
3. Trabajo real (thinking/reading/speaking) → poses de trabajo.
4. Borrador con texto → `listening`.
5. Reposo → `resting`.

La reacción de celebración dura **1.2 s** y vuelve sola al estado que le
correspondía. No usa temporizador de estado persistente: es una señal, igual que
`winkSignal` hoy.

---

## 5. Dónde vive cada cosa (sin romper la arquitectura)

`shared/` no puede importar `features/`, así que la mascota se mantiene **tonta**
y recibe todo por props. La derivación vive en la feature.

| Archivo                                                         | Cambio                                                                         |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `apps/mobile/src/shared/ui/SuiMark.tsx`                         | + 4 poses (`curious`, `cheer`, `nod`, `shy`) con geometría existente.          |
| `apps/mobile/src/shared/ui/SuiAnimatedMark.tsx`                 | + gestos finitos para las poses nuevas, con `reduceMotion` y `AppState`.       |
| `apps/mobile/src/shared/ui/motion/motionTokens.ts`              | + duraciones de reacción (`reaction`, `cheer`) y un `springs.nod`.             |
| `apps/mobile/src/features/chat/hooks/useSuiPresence.ts`         | + `reaction` como señal efímera con su expiración.                             |
| `apps/mobile/src/features/home/hooks/useSuiReaction.ts` (nuevo) | escucha `appEventBus` y devuelve la reacción + pose para la burbuja de Inicio. |
| `apps/mobile/src/features/home/components/SuiBubble.tsx`        | deja de ser estática: pasa `pose`, `speakSignal` y texto de reacción.          |
| `apps/mobile/src/shared/ui/ThinkingDots.tsx` (nuevo)            | micro-eco de tres puntos junto a la burbuja, sólo en trabajo real.             |
| `apps/mobile/src/shared/i18n/messages/sui.ts` (nuevo)           | frases de reacción ES/EN.                                                      |

Ningún archivo cruza la frontera `shared → features`. Lo verifica
`npm run architecture`.

---

## 6. Los tres cortes

### Corte P1 — Despertar la burbuja de Inicio (barato, visible)

- `useSuiReaction` escucha los eventos de logro y expone `{ pose, label }` por
  1.2 s.
- `SuiBubble` deja de ser estática: hoy siempre pasa `idle`; pasa a `cheer` o
  `nod` cuando corresponde, con haptic ligero.
- Poses `cheer` y `nod` en `SuiMark` + gesto finito en `SuiAnimatedMark`.
- `ThinkingDots` junto a la burbuja sólo en `thinking`/`reading`.

**Aceptación:** al completar una meta desde Inicio, la burbuja asiente o
festeja una vez y vuelve sola; con Reduce Motion se ve la pose quieta y el texto
de reacción, sin movimiento; no hay dos reacciones seguidas por el mismo evento.

### Corte P2 — Personalidad en el chat

- `curious` cuando la persona escribe una idea larga (borrador > 40 caracteres)
  y todavía no envió.
- `shy` cuando sube la racha al abrir el chat.
- Frases de reacción al lado del dock, con i18n ES/EN, sin duplicar las que ya
  muestra la burbuja del hilo.
- Eco de puntos junto al dock durante `thinking`.

**Aceptación:** en un hilo real, la cara cambia de forma distinguible entre
escribir, pensar, leer y hablar; el dock no pisa la flecha de retorno a 320 dp;
cero loops nuevos corriendo.

### Corte P3 — Coherencia y QA

- Reacciones también en el vacío del chat (portada grande).
- Revisión de claro/oscuro, fuente grande, ES/EN y Reduce Motion.
- `npm run check` en verde.

**Aceptación:** una captura de Sui celebrando y otra pensando se reconocen como
el mismo personaje; ninguna pantalla muestra dos mascotas animadas.

---

## 7. Lo que queda fuera a propósito

- **Boca o cejas dibujadas.** Cambio de marca; necesita ADR de diseño.
- **Locomoción por la pantalla.** Riesgo de distraer.
- **Avatar animado en cada burbuja del hilo.** Compite consigo mismo.
- **Reaccionar al clima, al calendario externo o a datos que no son logro
  propio.** Sui reacciona a lo que la persona hizo, no a telemetría.
- **Tono de personalidad del prompt.** Eso es el corte 5 de `CHAT_VIVO.md`.
- **Dependencias nuevas (Reanimated/Lottie).** Fuera por decisión de arquitectura.

---

## 8. Guardas de verificación

Antes de aceptar cada corte:

1. `npm run check` (o, si el entorno no corre la suite de componentes, `tsc`,
   `eslint`, `knip` y `npm run architecture` + `architecture:test`).
2. Pruebas nuevas en `SuiAnimatedMark.test.tsx` para cada pose: reduce motion,
   `AppState`, desmontaje y callback tardío.
3. Prueba de `useSuiReaction`: un solo disparo por evento, expiración correcta y
   limpieza del listener del bus.
4. Revisión manual: claro/oscuro, 320/375 dp, fuente grande, ES/EN y Reduce
   Motion activo.
5. Cero movimientos disparados por token: sólo por tiempo.

---

## 9. Resumen para decidir

- **Lo que ya está:** burbuja con ojos, siete poses, motor de animación con
  respiración, parpadeo y mirada.
- **Lo que se agrega:** cuatro poses nuevas, reacciones a logros reales,
  micro-eco de «pensando», y frases cortas al lado de la burbuja.
- **Lo que no se toca:** la marca (sin boca), la arquitectura, las dependencias,
  la capa de datos ni el streaming.
- **Riesgo:** bajo. Todo es aditivo, gated por `useReduceMotion`, y se puede
  apagar en un corte.
