# Plan de rediseño visual — "Atardecer en el lago"

- **Estado:** plan de trabajo pre-hackathon; todavía no es fuente canónica.
- **Creado:** 5 de octubre de 2026.
- **Canónico vigente:** [Sistema de diseño](DESIGN_SYSTEM.md). Este plan se
  vuelca ahí sólo después de validarlo en Android real.

Este documento existe para retomar el trabajo sin contexto previo. Leelo
completo antes de tocar código.

---

## 0. Estado del repo al escribir esto

- `main` = `c953831`, tag `demo-o2` (versión estable de la demo; es el respaldo).
- **Wave 2.5 aplicada pero sin commitear** (10 archivos). Ya revisada, con
  `npm run check` en verde y Prettier limpio en los archivos tocados:
  1. `usePomodoroStore.setFocusTarget`: en reposo y con otro paso, vuelve a
     duración completa (antes el paso 2 abría en `00:00` "completado").
  2. `PomodoroScreen`: oculta "Marcar paso como listo" si el objetivo es una
     meta sin hitos (el dominio la deja `not_completable`).
  3. `CelebrationToast` se movió de `TabNavigator` a `AppNavigator`, hermano del
     `Stack.Navigator`, para que se vea sobre Pomodoro.
  4. `TodayPlanCard` muestra la duración configurada en Pomodoro en vez de 25 fijo.
- **Pendiente antes de commitear la Wave 2.5:**
  - Probar en Android que la celebración se ve encima de Pomodoro.
  - `apps/mobile/eas.json` tiene un cambio ajeno a la Wave 2.5 (client IDs de
    Google OAuth y `SENTRY_DISABLE_AUTO_UPLOAD` en el perfil `demo`). Decidir
    aparte si va versionado, según
    [ADR-0009](../decisions/0009-config-no-versionada-y-secretos.md), y **no
    mezclarlo** en el commit de la Wave 2.5.
  - `docs/ESTADO_CIERRE_JORNADA.md` sigue sin rastrear.
- **Orden recomendado:** commitear la Wave 2.5 sola, y después arrancar el
  rediseño en una rama aparte. Si el rediseño no convence en el teléfono, se
  demuestra con la Wave 2.5 o con `demo-o2`.

---

## 1. Diagnóstico del diseño actual

Hecho sobre una captura real de Home en Android y el código de `OverviewScreen`,
`TodayPlanCard`, `PomodoroCard`, `PomodoroScreen`, `TabNavigator` y el tema.

- **Todo vive en un plano.** Las tarjetas son blancas con borde de 1 px
  (`outlineVariant`) sobre un fondo `#F6FAFC` casi igual. Separa la línea, no
  la luz.
- **Las sombras existen pero no se usan.** `elevation.ts` tiene la escala, pero
  Home y Pomodoro no la aplican. La sombra del botón Sui (opacidad 0.14) no se
  nota.
- **Radios inconsistentes:** el plan usa 28, el progreso y Pomodoro 16, y la
  pestaña activa se ve como un bloque cuadrado.
- **Fondo frío y vacío:** todo es azul-blanco; lo único cálido es el botón
  Enfocar.
- **La tarjeta del plan no se despega:** el celeste `primaryContainer` está
  demasiado cerca del fondo para ser la protagonista.
- **Barra inferior rígida:** blanca, de borde a borde, con una línea arriba, y
  tapa la tarjeta de Pomodoro a la mitad.
- **El botón Sui no manda:** mide 52 px, sobresale apenas 14 px y la etiqueta
  "Sui" no usa la fuente de marca.
- **Detalles visibles en la demo:**
  - Dice "Lunes, 5 De Octubre": `textTransform: 'capitalize'` le pone mayúscula
    a cada palabra.
  - Dice "1 días de racha": no hay forma singular.
- **Hipótesis por verificar:** en Android, los textos con peso 700 se ven más
  pesados o distintos que los de 600. La causa probable es `fontFamily:
'Poppins-Bold'` junto con `fontWeight: '700'`, que provoca una negrita
  sintética. No se arregla en este corte, porque toca la tipografía global.

**Se conserva:** la paleta azul, salvia y naranja; la jerarquía (plan, luego
progreso, luego Pomodoro); el naranja como acción de foco; el padding lateral
de 24; el logo junto al avatar.

---

## 2. Dirección visual

**La idea en una frase:** el día de Sui es un atardecer sobre el lago. El agua
es el azul de la marca, la hora dorada es el naranja de la llama, y lo
importante flota sobre una bruma suave.

### Tres capas

| Capa                    | Qué es                       | Cómo se ve                                                                         |
| ----------------------- | ---------------------------- | ---------------------------------------------------------------------------------- |
| Fondo (bruma)           | Fondo de pantalla            | El `background` actual; más adelante, un resplandor radial suave detrás del plan   |
| Superficie (flota)      | Tarjetas secundarias         | Blancas, sin borde, radio 28, sombra suave azul marino                             |
| Foco (noche con brillo) | Tarjeta del plan y botón Sui | Azul marino con un brillo naranja/azul adentro; son lo único oscuro de la pantalla |

### Roles de color (sin colores nuevos de marca)

- **Azul `primary`:** navegación, Sui, enlaces, estados activos.
- **Naranja `flame`:** foco y acción principal (Enfocar, Comenzar, el futuro
  anillo de Pomodoro) y la racha.
- **Salvia `secondary`:** progreso y completado.
- **Azul marino:** sólo para la capa de foco.

### Forma, sombra y tipografía

- **Forma:** tarjetas con radio 28; chips, botones e indicadores como cápsulas.
- **Sombra:** en modo claro reemplaza al borde. En modo oscuro no hay sombras:
  se usan superficies tonales con un borde finito.
- **Prohibido:** usar `primary` como `shadowColor`. Lo prohíbe `theme.ts`
  porque genera halos en modo oscuro. El halo de Sui es un `View` real.
- **Tipografía:** Poppins para la interfaz. Fredoka, la fuente de marca que ya
  está cargada, sólo en la etiqueta "Sui", el porcentaje de progreso y el
  título del plan vacío. Los números del temporizador llevan `tabular-nums`.

---

## 3. Fases

### Fase 1: primer corte (validar la dirección en el teléfono)

Son 6 archivos. No toca nada compartido con otras pantallas: ni
`createSurface`, ni `PressableCard`, ni la tipografía global.

| Archivo                                                      | Cambio                                                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile/src/shared/theme/colorScheme.ts`                | Tokens nuevos: `heroSurface`, `onHeroSurface`, `onHeroSurfaceVariant`, `heroDivider`, `heroGlowBlue` (claro y oscuro) |
| `apps/mobile/src/shared/theme/elevation.ts`                  | Sombras nuevas `soft` y `floating` en ambos esquemas; no se tocan `level0` a `level5`                                 |
| `apps/mobile/src/application/navigation/TabNavigator.tsx`    | Barra flotante tipo cápsula **sin** `position: absolute` y botón Sui con halo                                         |
| `apps/mobile/src/features/home/components/TodayPlanCard.tsx` | Tarjeta azul marino con brillo SVG y el botón "Enfocar · X min" a todo el ancho                                       |
| `apps/mobile/src/features/home/screens/OverviewScreen.tsx`   | Tarjeta de progreso nueva, fecha con mayúscula sólo al inicio y racha en singular                                     |
| `apps/mobile/src/shared/i18n/messages/home.ts`               | Clave nueva `home.streakDay` en ES y EN                                                                               |

**Por qué el riesgo es bajo:**

- `react-native-svg` ya viene en la app instalada (lo usa `SuiDoodle` en Home),
  así que no hace falta otro build nativo.
- La barra sigue fuera de las pantallas, así que ninguna lista necesita más
  relleno abajo.
- No hay dependencias nuevas.

**Inconsistencia esperada durante la validación:** la tarjeta de progreso queda
nueva y justo debajo sigue `PomodoroCard` vieja (radio 16, con borde). Es el
costo de cortar acá y no significa que la dirección falle.

#### Prompt para Codex (Fase 1)

```text
Repo Sui (apps/mobile). Leé AGENTS.md (comentarios en español con voseo nica). Rediseño visual, primer corte. SOLO estilo: sin cambiar lógica, navegación, stores ni textos existentes; conservá todos los testID y accessibilityLabel/Role/State. Sin dependencias nuevas (react-native-svg y expo-haptics ya están). Hex sólo en archivos de tema. Tocá ÚNICAMENTE estos 6 archivos (y sus tests si se rompen):

1) shared/theme/colorScheme.ts — agregá al tipo y a ambos esquemas:
   heroSurface, onHeroSurface, onHeroSurfaceVariant, heroDivider, heroGlowBlue.
   Claro: SUI_BRAND.navy / '#F5F8FA' / 'rgba(245,248,250,0.72)' / 'rgba(255,255,255,0.12)' / SUI_BRAND.blue.
   Oscuro: '#174D69' / '#F5F8FA' / 'rgba(245,248,250,0.75)' / 'rgba(255,255,255,0.14)' / SUI_BRAND.blue.
   Actualizá el comentario de flame: foco/acción principal + racha.

2) shared/theme/elevation.ts — agregá en LIGHT y DARK (sin tocar level0–5):
   soft: claro elevation(8, 0.07, 20, 3, SUI_BRAND.navy); oscuro elevation(0, 0, 0, 0).
   floating: claro elevation(12, 0.12, 28, 8, SUI_BRAND.navy); oscuro elevation(6, 0.4, 16, 8).

3) application/navigation/TabNavigator.tsx (MainTabBar/tabBarStyles), SIN position absolute:
   - barSurface: fondo colors.background, sin borde superior, paddingHorizontal 16, paddingBottom max(insets.bottom, 8) + 8, paddingTop 8.
   - Cápsula interna (barContent): alto 64, borderRadius full, fondo surface, ...theme.elevation.floating; en oscuro además hairline outlineVariant. paddingHorizontal 8, alignItems center.
   - iconShellActive: cápsula 52x30, radio full, primaryContainer.
   - Sui: círculo 60 primary, aro 4 en surface, isotipo 28, marginTop -24; detrás un halo de 76 (View absoluto, primaryContainer, opacidad 0.7, radio full); etiqueta con type.brandLabel en primary. Al tocar: Haptics.impactAsync(Light) (con catch) y escala 0.96 vía Pressable/Animated.
   Pasá theme.elevation y theme.scheme al componente si hace falta; no cambies sus props públicas más allá de eso.

4) features/home/components/TodayPlanCard.tsx (incluye estado vacío):
   - card: fondo heroSurface, radius.xl, overflow hidden, ...elevation.soft.
   - Brillo: Svg absoluto (pointerEvents none, StyleSheet.absoluteFill) con dos RadialGradient: flame 0.35→0 arriba-derecha y heroGlowBlue 0.25→0 abajo-izquierda.
   - Textos: título y eyebrow en onHeroSurface; subtítulo, origen y razón en onHeroSurfaceVariant; deadlineChip con fondo flame y texto onFlame. Conservá el pulseDot flame.
   - CTA: una sola cápsula flame a todo el ancho, minHeight 54, texto `${t('home.plan.focus')} · ${t('home.plan.minutes', { minutes: focusMinutes })}`; play dentro de un círculo onFlame de 28 con ícono flame. Quitá el texto de minutos suelto. Mismo testID y accessibilityLabel.
   - Pasos 2–3: borde superior heroDivider; círculo de número con fondo 'rgba(255,255,255,0.10)' (pasalo a token si preferís) y texto onHeroSurface; títulos onHeroSurface.
   - Vacío: mismo fondo; título con type.brandDisplaySm; botón principal flame; secundario con fondo heroDivider y texto onHeroSurface.

5) features/home/screens/OverviewScreen.tsx:
   - Fecha: quitá textTransform capitalize del título y capitalizá sólo la primera letra en código (toLocaleUpperCase sobre el primer carácter).
   - progressCard: sin borde, radius.xl, padding 20, fondo surface, ...elevation.soft (en oscuro hairline outlineVariant). Barra de 10 de alto. progressPercent con type.brandDisplaySm en primary. Racha y XP como dos chips cápsula (racha: flameContainer/onFlameContainer; XP: primaryContainer/onPrimaryContainer) en vez de la fila con divisor. Racha: streak === 1 ? t('home.streakDay') : t('home.streakDays').
   - No toqués PomodoroCard, ResumeNudge, StarterSeedBanner ni la agenda.

6) shared/i18n/messages/home.ts: 'home.streakDay': ES 'día de racha', EN 'streak day'.

Al final: npx prettier --write SÓLO sobre los archivos tocados y npm run check en verde. Sin commit. Reportá los archivos tocados, si algún test cambió y cualquier decisión fuera de esto.
```

#### Revisión del diff antes de probarlo

`npm run check` **no** revisa formato. Revisalo aparte:

```bash
git diff --stat
npx prettier --check $(git diff --name-only)
```

Si Prettier marca archivos que ya venían mal en `HEAD`, como
`usePomodoroStore.ts` o algunos tests, no los formateés completos: eso mete
ruido en el diff.

#### Checklist en Android real

Capturas de Home en modo claro y oscuro, con un plan de 1 paso, con 3 pasos y
con el plan vacío.

1. La barra se ve despegada de los bordes, y Sui sobresale con su halo sin
   tapar las pestañas vecinas.
2. La pestaña activa es una cápsula, no un bloque cuadrado.
3. La tarjeta del plan es lo primero que mira el ojo, el brillo no ensucia el
   texto y el botón se lee como "Enfocar · X min".
4. Dice "Lunes, 5 de octubre" y "1 día de racha"; con 2 o más, "días de racha".
5. Las sombras se ven suaves, no grises ni duras.
6. El flujo de la demo (Enfocar, sesión, marcar paso, volver a Hoy y el
   siguiente paso) funciona igual que antes.
7. Observación, sin arreglarla: si los textos de peso 700 se ven distintos a
   los de 600.

**Si falla:** se descarta la rama y se demuestra con la Wave 2.5 o con
`demo-o2`.

### Fase 2 y 3 juntas (decisión del 5 de octubre, de noche)

La Fase 1 ya está aplicada en el working tree y sin commitear. Se decidió no
esperar la prueba en el teléfono: se implementan la Fase 2 y la Fase 3 de un
solo, y después se prueba todo junto en Android.

### Fase 2: extender el lenguaje (sólo si la Fase 1 convence)

- **`PomodoroCard.tsx`:** una fila tipo cápsula de 64 de alto, sin borde y con
  `elevation.soft`. Ícono en `flameContainer`, "Pomodoro" con su texto
  secundario y el tiempo a la derecha; si corre, un punto naranja y el tiempo
  en naranja. Así entra completa arriba de la barra.
- **`ResumeNudge.tsx`:** radio 28, sin borde y con `elevation.soft`; en modo
  oscuro, un borde finito.

### Fase 3: segunda pasada (después de validar, idealmente después del hackathon)

**Anillo en `PomodoroScreen.tsx`:**

- Anillo SVG de 260 de diámetro y trazo 14: el fondo del anillo en
  `surfaceContainerHigh` y el progreso en `flame` con puntas redondeadas.
- Adentro, el tiempo en `onSurface` a 56 px con `tabular-nums`.
- Al completar, el anillo pasa a `secondary` con un check.
- "Comenzar" y "Reanudar" en `flame`; "Pausar" y "Reiniciar" como cápsulas en
  `surface`; "Marcar paso como listo" en `secondary`.
- Las tarjetas del paso enfocado y de ajustes con radio 28 y sin borde.

**Bruma:**

- SVG en posición absoluta centrado detrás de `TodayPlanCard`:
  `flameContainer` y `primaryContainer` al 60 %, o al 25 % en oscuro, con
  `pointerEvents` en `none`.
- La misma bruma detrás del anillo.
- Va centrada en la tarjeta y no arriba, para que no se note el corte con el
  encabezado sólido de las pestañas.

**Respuesta al toque:** Enfocar y Comenzar con `Pressable`, escala a 0.97 en
100 ms y vibración ligera.

**Resto de pantallas:** llevar el lenguaje a Metas, Hábitos, Agenda y Chat. Si
se necesitan, agregar los presets `card` y `floating` a `createSurface` como
presets **nuevos**, sin cambiar `level1` ni `level2`.

**Otros pendientes:**

- Respiración sutil del halo de Sui, respetando "reducir movimiento".
- Arreglo de la negrita en Android, si la Fase 1 confirma la hipótesis.
- Volcar la dirección al [sistema de diseño](DESIGN_SYSTEM.md), que hoy dice
  "naranja sólo para acción prioritaria, racha o celebración" y sigue siendo
  compatible.

---

## 3.1 Prompt para Codex (Fase 2 + Fase 3, de un solo)

La Fase 1 ya está en el working tree. No la rehagas ni toques la barra. El
prompt completo es este:

```text
Repo Sui (apps/mobile). Leé AGENTS.md y docs/product/REDISENO_VISUAL.md. La Fase 1 del rediseño YA está aplicada: no la rehagas y no toques TabNavigator, colorScheme ni elevation. Seguí con Fase 2 y Fase 3 de un solo. SOLO estilo: sin lógica nueva, sin stores, sin textos nuevos, sin dependencias nuevas. Conservá todos los testID y la accesibilidad. Hex sólo en archivos de tema. Sin commit.

1) PomodoroCard.tsx: fila cápsula de alto 64, radio full, fondo surface, ...elevation.soft y sin borde (en oscuro, hairline outlineVariant). Ícono timer en un círculo flameContainer. Título y el texto secundario que ya existe; el tiempo a la derecha en titleLg. Si running, un punto de 8 px en flame y el tiempo en flame. Mismo onPress y testID.

2) ResumeNudge.tsx: radio xl, sin borde, ...elevation.soft; en oscuro, hairline outlineVariant. No cambies cuándo aparece ni el descarte.

3) PomodoroScreen.tsx:
- Anillo SVG de 260, trazo 14, strokeLinecap round. Fondo del anillo: surfaceContainerHigh. Progreso: flame. Fracción recorrida = 1 - remainingSeconds / (minutes*60), entre 0 y 1; en idle queda en 0. En estado completed, el anillo pasa a secondary y se muestra un check. El tiempo va adentro, a 56 px, color onSurface, fontVariant tabular-nums.
- Comenzar y Reanudar: fondo flame, texto e ícono onFlame. Pausar y Reiniciar: cápsulas surface con elevation.soft, sin borde. "Marcar paso como listo": fondo secondary, texto onSecondary. No cambies cuándo se muestra cada botón (la meta sin hitos sigue sin botón de completar).
- Tarjeta del paso enfocado y tarjeta de ajustes: radio xl, sin borde, elevation.soft; en oscuro, hairline outlineVariant. El ícono del paso enfocado va en un círculo flameContainer.
- Bruma detrás del anillo: Svg absoluto, pointerEvents none, dos RadialGradient (flameContainer y primaryContainer) al 60 % en claro y al 25 % en oscuro.

4) OverviewScreen.tsx: la misma bruma, absoluta y centrada detrás de TodayPlanCard (no detrás del encabezado). pointerEvents none. Si el SVG se repite, extraé un componente chico en shared/ui y usalo en las dos pantallas. No toques la agenda ni el banner de ejemplo.

5) TodayPlanCard (botón Enfocar) y PomodoroScreen (Comenzar): Pressable con escala 0.97 en 100 ms y Haptics.impactAsync(Light) con catch. No cambies el resto de esas pantallas.

No hagas: Metas, Hábitos, Agenda, Chat, respiración del halo, ni el arreglo de fontWeight. No toques eas.json.

Al final: npx prettier --write sólo sobre los archivos tocados, y npm run check en verde. Sin commit. Reportá archivos, tests tocados y cualquier decisión fuera de esto.
```

## 4. Riesgos

- **Demo primero:** todo el rediseño va en una rama aparte. `demo-o2` y la
  Wave 2.5 commiteada son el respaldo.
- **Sombras en Android:** con `elevation` alta se ven grises y duras. El techo
  es 3 para tarjetas y 8 para la barra. `shadowColor` sólo funciona desde
  Android 9 (API 28); en versiones anteriores queda gris, y se acepta.
- **Modo oscuro:** cada token nuevo lleva su valor oscuro y las sombras se
  apagan. Hay que revisar las dos capturas.
- **Tests:** no se tocan `testID`, etiquetas de accesibilidad ni textos
  existentes, salvo la clave nueva en singular.
- **Rendimiento:** los degradados son estáticos y el futuro anillo se actualiza
  4 veces por segundo con un solo `Circle`. Es barato.

---

## 5. Reglas del repo que aplican

- Comentarios, docs y commits en español con voseo nica; el prefijo y el scope
  van en inglés (`feat(home): …`). Mirá `git log` antes de escribir el tuyo.
- Hex sólo en los archivos de tema; los componentes piden los tokens con
  `useAppTheme()`.
- Antes de cerrar: `npm run check` y Prettier sobre los archivos tocados.
- Nada de secretos ni artefactos generados en los commits.
