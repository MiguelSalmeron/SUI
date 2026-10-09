# Sui contextual en Home + burbuja mini

- **Estado:** idea solidificada v0, no es fuente canónica.
- **Creado:** 8 de octubre de 2026.
- **Canónico vigente:** [PRD](PRD.md), [Sistema de diseño](DESIGN_SYSTEM.md) y [Chat](../explanation/chatbot.md). Este doc no los reemplaza.
- **Alcance:** solo diseño/flujo v0 mini, cero sensores nuevos en v0.

## 1. Decisión

Sui deja de ser mudo en Home. Mira contexto ya disponible en el dispositivo y suelta una sola burbuja corta cuando vale la pena. Tocar la burbuja abre el chat con el draft ya puesto, sin auto-enviar.

Tres reglas:

1. **Sugiere suave, nunca empuja.** Describe estado -> 1 micro-acción -> pregunta.
2. **Una burbuja, no un muro.** Máx 1 visible, se descarta, se apaga.
3. **Sin permiso nuevo en v0.** Solo usa metas, hábitos, agenda local, Calendar en caché y hora del día. Clima/ubicación quedan para v1 con permiso explícito.

## 2. Dónde vive

Verificado contra código el 8 de octubre de 2026:

- `apps/mobile/src/features/home/screens/OverviewScreen.tsx` -> arma Home, `emptyState`, `dayPlan`, `timelineItems`.
- `apps/mobile/src/features/home/components/TodayPlanCard.tsx` -> tarjeta próxima acción, no se toca en v0.
- `apps/mobile/src/features/chat/screens/ChatScreen.tsx` -> chat full, draft en `sui-chat-draft-v1`, estado vacío con 4 sugerencias.
- `apps/mobile/src/features/chat/services/chatPrompt.ts` -> ficha con 3 metas + 3 hábitos + momento día, tope 80 títulos.
- `apps/mobile/src/application/navigation/TabNavigator.tsx` -> botón central Sui abre chat.

La burbuja va entre subtítulo de fecha y `TodayPlanCard`. Fijate que no va adentro de la tarjeta: esa tarjeta ya trae glow + focus + pasos, meter aviso adentro la infla.

```text
Home / Inicio
[fecha + mensaje breve]
[Sui 32dp] Llueve 5pm, ¿movemos correr? [x]
[TodayPlanCard existente, sin cambios]
[Progreso día]
[Agenda cronológica]
```

## 3. Contenido v0

Tipos: `clima_demo | carga_alta | oportunidad | celebracion`. En v0 clima es texto demo derivado de hora/agenda, sin API real.

Ejemplos ES/EN vía i18n:

- carga: "Traés 6 pendientes hoy. No te empujo, ¿hacemos solo 15 min techo?"
- oportunidad: "Tenés hueco 5-6pm antes de cena. ¿Metemos 20 min portafolio?"
- celebración: "Cerraste 3 de 4 hoy. ¿Revisamos lo que queda?"

Tono: valida 1 frase, 1 micro-acción con nombre de meta/hábito, pregunta abierta. Nada de culpa ni urgencia artificial.

## 4. Interacción

- Tap texto burbuja -> `navigation.navigate('Chat')` + guarda draft en `CHAT_DRAFT_KEY` con motivo + próxima acción. Chat no auto-envía, solo enfoca input.
- Tap `x` -> oculta burbuja por hoy. Target 44dp, rol button, label accesible.
- Sin metas ni hábitos (`emptyState`) -> no hay burbuja contextual, se conserva tarjeta educativa actual.
- Sin red -> burbuja local sigue visible, chat usa reintento existente, sin loader full.

## 5. Reglas calma

- Agrupa cambios, no una burbuja por cambio.
- Máx 2-3/día, 1 visible a la vez.
- Respeta quiet hours, días descanso y switch off en Ajustes.
- Reconcilia al entrar a Home y al volver a foreground, nunca pide permiso ahí.
- Ficha al chat solo lleva ventana necesaria, nunca historial full ni títulos a telemetría.
- Crisis en texto usa `EmergencyOverlay` actual, no motivación agresiva.

## 6. Lo que no entra en v0

- API clima/ubicación real, sensores, lectura fina GPS.
- Botones `Mover / Mínimo / Pausar` dentro de burbuja o chat.
- Reprogramación automática sin confirmación.
- Cambios a proxy, TTL 48h, ventana contexto o tope tokens.
- Nueva tab, badge numérico, push adicional o sonido propio.

## 7. Aceptación v0

1. Con cero metas/hábitos no hay burbuja.
2. Con carga alta aparece 1 burbuja, se descarta y no vuelve hoy.
3. Tap abre chat con draft precargado y foco en input, sin envío automático.
4. Off en Ajustes apaga burbuja por completo.
5. `npm run check` pasa, ES/EN completos, a11y 44dp y lector anuncian motivo.
6. Ningún título de meta/hábito sale a logs o telemetría.
