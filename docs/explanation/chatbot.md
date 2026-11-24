# Chatbot de acompañamiento

Sui ofrece acompañamiento conversacional preventivo. No sustituye atención médica, psicológica ni servicios de emergencia.

## Objetivos

- Proteger la clave del proveedor de IA.
- Mantener el historial sensible en el dispositivo.
- Mostrar respuestas progresivas mediante SSE.
- Detectar señales de crisis antes de enviar contenido al modelo.
- Limitar costo y abuso por usuario autenticado.

## Flujo

```text
Cliente Expo
  ├── detecta crisis localmente
  ├── crea ficha emocional y ventana de contexto
  ├── obtiene Firebase ID token
  └── abre SSE
        ↓
Firebase Function chatProxy
  ├── verifica bearer token
  ├── valida y recorta mensajes
  ├── aplica rate limit por UID
  ├── llama Azure OpenAI
  └── normaliza SSE
        ↓
Cliente actualiza mensaje en Zustand
```

## Cliente

El módulo vive bajo `src/features/chat`:

- `screens`: orquestación de conversación.
- `components`: mensaje, input y overlay de emergencia.
- `store`: historial temporal y estado de streaming.
- `services`: prompts, detección de crisis, configuración y transporte SSE.
- `types`: contratos internos.

`react-native-sse` proporciona transporte compatible con React Native. El cliente cierra la conexión al abandonar la pantalla o cancelar el flujo.

## Privacidad

- El historial usa AsyncStorage con clave `sui-chat-v1`.
- Mensajes con más de 48 horas se eliminan durante rehidratación y uso.
- El historial no se guarda en Firestore.
- Solo la ventana reciente necesaria se envía al backend.
- Tokens y secretos nunca se escriben en logs.

## Contexto

El prompt combina instrucciones de seguridad/voz, idioma activo, nombre de
cuenta cuando existe, hasta tres metas activas con progreso, hasta tres hábitos
activos con racha, momento local del día y racha global, más ventana
conversacional reciente. El modelo debe responder en máximo 80 palabras:
validar en una frase, proponer una sola micro-acción concreta ligada a una
meta o hábito por nombre, y cerrar con una pregunta abierta breve.
Bienvenida no recopila perfil psicológico, cronotipo, carrera ni objetivos
obligatorios.

El backend limita cantidad y longitud de mensajes nuevamente. La validación del servidor no confía en los límites del cliente.

## Protocolo de crisis

Antes de abrir la conexión al proxy, el cliente compara el texto con una configuración de crisis.

- Fuente regional: `app_config/crisis/regions/{COUNTRY}-{locale}`.
- Fallback remoto: documento Firestore `app_config/crisis`.
- Fallback: `DEFAULT_CRISIS_CONFIG` incluido en la aplicación.
- Resultado positivo: se interrumpe el envío y se muestra `EmergencyOverlay`.

Los contactos deben revisarse por país y por especialistas responsables del producto.

## Backend

`functions/src/index.ts` solo compone el endpoint. Los módulos internos separan autenticación, configuración, rate limiting, validación, proveedor Azure y retransmisión SSE.

Límites actuales:

| Control                  |             Valor |
| ------------------------ | ----------------: |
| Mensajes máximos         |                12 |
| Caracteres por mensaje   |              2000 |
| Tokens máximos de salida |               600 |
| Timeout upstream         |       90 segundos |
| Requests por UID         | 30 por 60 minutos |

Rate limit es fail-open ante fallos transitorios de Firestore. Antes de escala
masiva requiere monitorización de abuso y evaluación de fail-closed selectivo.

## Proveedor

El proveedor actual es Azure OpenAI Foundry con deployment configurable mediante `AZURE_MODEL`. La clave `AZURE_OPENAI_API_KEY` vive en Firebase Secret Manager.

El cliente conoce únicamente la URL del proxy mediante `EXPO_PUBLIC_CHAT_PROXY_URL`.

## Operación

- [Desplegar proxy](../how-to/deploy-chat-proxy.md)
- [Privacidad y crisis](privacy-and-crisis.md)
- [Referencia de API y almacenamiento](../reference/api-and-theme.md)

## De una idea a una meta

El flujo `goal_proposal_v1` conecta Chat con metas e hitos existentes. Se activa
con `EXPO_PUBLIC_CHAT_PLAN_PROPOSALS_ENABLED=true`; permanece apagado por defecto.
Publicá primero el backend compatible y verificá el flujo antes de activar el
cliente. Esta implementación no incluye despliegue.

Los ejemplos **Convertir idea en pasos** y **Dividir una meta** preparan texto en
el input: la persona lo completa y envía. El acompañamiento emocional y el filtro
de crisis siguen disponibles. Cuando se pide planificar y el objetivo está claro,
Sui propone entre tres y cinco hitos de hasta veinte minutos; no exige pregunta
final. La fecha se propone únicamente si la persona la expresó.

La tarjeta dice **Propuesta · sin guardar**. **Revisar propuesta** abre una revisión
con título, texto, minutos por hito (enteros entre 1 y 180), selección y controles
para subir/bajar pasos. Se necesita al menos un paso. Cancelar conserva edición y
orden dentro del historial local de 48 horas.

El destino inicial es **Meta nueva** y exige una fecha válida desde hoy. Al elegir
**Añadir a meta existente**, la persona selecciona una meta activa; la IA no elige
por ella. Se conservan fecha, importancia, espejo y pasos anteriores. La nueva meta
usa importancia baja, `mirrorToGoogle=false` e incluye hoy y vencimiento en sus
días de impacto.

Los únicos controles que modifican productividad son **Crear meta con N pasos** y
**Añadir N pasos**. La confirmación se conserva en disco antes de aplicar la
operación. Un fallo mantiene esa confirmación para reintentar el mismo guardado;
la revisión queda bloqueada para evitar cambiar el destino de una operación de
resultado incierto. Un rechazo previo a escribir por destino inexistente permite
corregir la elección; nunca se congela una confirmación con destino vacío. No hay reintento automático.

`applyChatPlan`, API pública de productividad, devuelve IDs reales después de
escribir el sobre local. El lote comparte la cola de escrituras locales de guardado y sincronización;
las esperas de red quedan fuera de esa cola. Una respuesta de sync preserva
ediciones, incorporaciones y bajas locales hechas durante la solicitud.
IDs derivados de la operación permiten reconocer doble toque y reintento tras
reinicio. Un error de disco revierte las incorporaciones en memoria, conserva el
borrador y muestra error. Una meta eliminada o completada se rechaza. Se verifica
el dueño antes y después de la escritura; cambiar de cuenta invalida propuestas
pendientes, incluso al volver a la cuenta anterior.

El éxito indica **Guardado en este dispositivo**, título y cantidad. Estado de
nube se muestra aparte. **Ver meta** abre la meta expandida. **Enfocar primer paso**
usa los IDs devueltos y su duración contextual sin cambiar la preferencia habitual.
La persona inicia el temporizador. Una sesión activa o pausada ofrece volver a
ella; no se reemplaza. La pausa conserva su tiempo después de reiniciar.

### Contrato de streaming

El cliente anuncia `capabilities: ["goal_proposal_v1"]` y fecha local de referencia.
Sin esa capacidad se conserva el protocolo anterior. El modelo añade al final un
bloque entre `<sui_goal_proposal>` y `</sui_goal_proposal>`, con `title`, `milestones`
(`id`, `title`, `estimatedMinutes`) y `deadline` opcional. Cliente y servidor usan
el parser de `@sui/contracts`; títulos tienen límite de 240 caracteres.

El proxy retiene delimitador y JSON aunque lleguen divididos entre chunks. Mantiene
texto por eventos `data: {"content":"..."}` y emite un evento SSE `proposal`
validado antes de `[DONE]`. El JSON nunca se pinta como conversación. Sólo se
acepta la propuesta con finalización normal del proveedor. JSON inválido, límites,
truncamiento o fallo de transporte descartan la propuesta y conservan el texto
recibido para reintento explícito. El cliente retiene el evento hasta `[DONE]`, así
cancelar tampoco deja una propuesta accionable. No se registra contenido de Chat
ni propuestas en logs.

`Milestone.estimatedMinutes?` viaja en sync. Datos anteriores siguen válidos;
normalización descarta duraciones inválidas y su ausencia conserva duración
habitual. Inicio utiliza la duración del primer hito pendiente cuando existe.
