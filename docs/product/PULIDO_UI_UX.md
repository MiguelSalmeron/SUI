# Pulido de UI/UX — Sui y el chat

- **Estado:** propuesta. No es fuente canónica.
- **Creado:** 22 de octubre de 2026.
- **Canónico vigente:** [Sistema de diseño](DESIGN_SYSTEM.md) define interfaz.
  Este documento sólo propone; nada de acá entra al sistema de diseño hasta
  validarlo en Android real.

Este documento existe para que el pulido no se discuta de nuevo desde cero.
Cada idea viene con la evidencia que la sostiene, así que se puede aceptar o
descartar leyendo, sin abrir el código.

---

## 0. La queja, traducida

«Se ve muy genérica, y el chatbot aún más».

Eso no es un problema de falta de adornos: es un problema de **identidad
despareja**. El app ya tiene un lenguaje visual propio, y el chat quedó fuera de
él.

Hay un patrón medible y fácil de explicar:

- **Inicio** tiene portada azul marino, bruma de color, barra flotante en
  cápsula y la cifra del día en la tipografía de marca.
- **Pomodoro** tiene anillo, estados con color y celebración.
- **Metas, Hábitos, Agenda y Progreso** tienen doodles propios.
- **El chat** no usa la bruma, ni la portada, ni la tipografía de marca, ni la
  mascota. Usa el layout de referencia de cualquier wrapper de LLM: avatar,
  nombre, hora por mensaje, texto a todo lo ancho, cápsula con flecha, chips de
  sugerencia y contador de caracteres.

La mascota, que es el activo más difícil de copiar que tiene el producto, está
en el chat **apagada y siempre en reposo**. Ese solo hecho explica buena parte
de la sensación de «genérico».

Y la segunda causa es de copy: el estado vacío empieza como diario íntimo
(«¿cómo te sientes hoy?», «escribe lo que sientes»), cuando la joya del producto
es otra: **idea → 3–5 pasos → enfocar**. Quien abre el chat por primera vez
recibe el pitch equivocado.

---

## 1. Reglas del juego

Antes de las ideas, las guardas que ninguna de ellas rompe. Están en el sistema
de diseño y este documento no las negocia:

- **Sin colores nuevos.** La paleta ya alcanza; el problema es de uso, no de
  cantidad.
- **Sin degradados en tarjetas.** El color entra por la portada y por la bruma,
  no por rellenos.
- **Sin animación nueva de librería.** Lo que ya existe (`motionTokens`,
  `useReduceMotion`) es suficiente para todo lo de acá.
- **Lo decorativo no se mueve en bucle.** El único loop permitido es el que
  está especificado en el protocolo de la mascota.
- **La cara de Sui no dibuja boca.** Es decisión de marca, no un pendiente.
- **Todo respeta reduce motion, modo oscuro y ES/EN.** Nada de textos quemados.

Con eso claro, las ideas.

---

## 2. Chat: ocho ideas, ordenadas por retorno

### 2.1. Devolverle la vida al dock

**Hoy:** el dock de la mascota se monta con presencia fija en reposo y
animación desactivada, y queda memoizado de modo que nunca cambia de estado.

**Propuesta:** que la mascota del chat use los estados que el producto ya tiene
especificados: pensando mientras llega la respuesta, leyendo metas mientras se
arma el contexto, hablando mientras se transmite el texto, preocupada cuando el
mensaje de la persona pide cuidado, y en reposo cuando no pasa nada.

**Por qué primero:** es el cambio más barato de todos y el de mayor retorno
visual. La criatura ya sabe respirar, parpadear y mirar sola; hoy se le pide que
finja estar apagada justo en la pantalla donde más se mira.

**Riesgo:** que el estado salte antes de tiempo y la criatura quede mintiendo
(«hablando» sin texto en pantalla). Se resuelve atando la presencia al mismo
evento que ya dispara el primer token, no al envío del mensaje.

### 2.2. Reanclar el estado vacío al plan

**Hoy:** el saludo dice «¿En qué avanzamos hoy?» y dos líneas después el texto
de apoyo dice «Estoy aquí para escucharte. Cuéntame cómo te sientes hoy». El
campo de texto pide «escribe lo que sientes…».

**Propuesta:** un vacío con una sola promesa, la del plan: qué se va a hacer
hoy, en cuántos pasos, y cuál se puede enfocar primero. Las sugerencias tienen
que ser la puerta principal, no una alternativa al lado de una invitación
emocional.

**Por qué:** hoy el app se presenta como diario y entrega como planificador.
Ese desajuste se paga en la primera sesión. Es media hora de i18n y cambia la
primera impresión completa.

**Ojo:** el acompañamiento emocional no se borra, se **reubica**. Sigue siendo
una respuesta válida cuando la persona la pide; lo que no se puede es ser la
primera cosa que se ofrece.

### 2.3. Darle portada al chat

**Hoy:** es la única pantalla de feature sin doodle ni mascota grande. Las
otras cuatro lo tienen.

**Propuesta:** portada en la misma superficie que Inicio, con la bruma de color
y la mascota grande, el saludo en la tipografía de marca y las sugerencias en
grilla de 2×2 con icono y una línea de descripción — el mismo lenguaje que ya
usa el selector de intención del onboarding, para que se reconozca como el mismo
producto.

**Por qué:** convierte la sensación de «pantalla de mensajes» en «la pantalla de
Sui». Es el cambio de más impacto del documento y el que más se nota en captura.

**Cuidado:** la portada vive **sólo en el vacío**. En cuanto hay hilo, manda la
conversación; no se repite el bloque arriba de cada respuesta.

### 2.4. Dejar de repetir la cabecera cuarenta veces

**Hoy:** cada respuesta pinta avatar, nombre y hora. Diez respuestas son diez
avatares idénticos y diez horas.

**Propuesta:** identidad una vez por turno —o ninguna, porque el dock ya la
da—, texto a todo el ancho, y la hora sólo cuando hace falta: en separadores de
día («Hoy», «Ayer», fecha corta). Con la retención de 48 horas alcanza para tres
días y reemplaza los timestamps sueltos.

**Por qué:** el apilado de avatares es la firma visual exacta de cualquier
chatbot genérico. Quitarla y agrupar por día hace que el hilo se lea como
conversación y no como log.

**Cuidado:** el separador de día tiene que ser sobrio, sin caja. Una línea de
texto centrada en gris alcanza; si se vuelve tarjeta, compite con los mensajes.

### 2.5. Que el composer deje de delatarse

**Hoy:** el contador de caracteres está siempre visible debajo del campo, aunque
el campo esté vacío. Y el botón de enviar usa el azul primario.

**Propuesta:** el contador aparece sólo cuando el texto se acerca al límite.
El botón de enviar pasa al naranja de acción prioritaria —enviar ES la acción
prioritaria de esa pantalla— con el icono en el color de contraste.

**Por qué:** el contador permanente es ruido que grita «formulario». Y el
sistema de diseño ya dice que el naranja es para la acción que la persona tiene
que tomar; hoy el botón más tocado del app es el único que no lo usa.

**Decisión abierta:** el naranja en un botón que se toca mil veces por sesión
satura. Antes de aplicarlo hay que mirarlo en el teléfono: si cansa, queda
naranja sólo en el estado listo para enviar y neutro cuando el campo está vacío.

### 2.6. Quitar la sugerencia duplicada

**Hoy:** el mismo conjunto de sugerencias se pinta dos veces: como chips grandes
en el estado vacío y otra vez como fila horizontal encima del campo de texto.

**Propuesta:** en el vacío, la grilla grande de la portada (ver 2.3). En el hilo,
que la fila aparezca sólo cuando Sui terminó de responder y se esconda en cuanto
la persona empieza a escribir.

**Por qué:** dos affordances idénticas compiten y la permanente le roba alto al
composer en un teléfono chico.

### 2.7. Un camino de vuelta al final

**Hoy:** si la persona se va para arriba en el hilo, el seguimiento automático
se apaga y no vuelve hasta que toca el fondo. Si Sui sigue escribiendo, no hay
señal ni atajo.

**Propuesta:** píldora flotante de «Ir al final» con la elevación flotante que
ya existe, visible sólo cuando se está arriba y hay respuesta en curso.

**Por qué:** es el detalle que separa un chat que se siente terminado de uno que
se siente armado con un componente de ejemplo.

### 2.8. Sacar la acción destructiva del texto corrido

**Hoy:** «Limpiar» es un texto plano en el encabezado. Es una acción
destructiva con el mismo peso visual que el título.

**Propuesta:** un icono o un menú de tres puntos que abra el diálogo de
confirmación que ya existe en el sistema de componentes.

**Por qué:** una acción destructiva en texto suelto se ve descuidada y le roba
aire al dock, que ahora necesita respirar por la idea 2.1.

---

## 3. Resto del app: cuatro ideas

### 3.1. Terminar «Atardecer» donde ya está especificado

Metas, Hábitos, Agenda y Progreso siguen con borde fino y esquina chica,
mientras Inicio y Pomodoro ya flotan con sombra y esquina grande. Media app
nueva y media plana se lee como app a medio terminar, y eso también alimenta la
sensación de «genérico».

Ya está catalogado en [ideas de mejora de UX](IDEAS_MEJORA_UX_PRODUCTO.md) y
especado en el [plan de rediseño](REDISENO_VISUAL.md). Se nombra acá porque es
prerequisito de todo lo demás: pulir el chat sobre un app a medio vestir no
arregla la impresión general.

### 3.2. Voz tipográfica en los títulos

La tipografía de marca aparece sólo en cifras sueltas del progreso. Los títulos
de pantalla y el nombre del día en Inicio en la variante de display dan una
firma reconocible sin inventar componentes. Está dentro de lo que el sistema de
diseño permite; sólo hay que usarlo con disciplina: display para títulos y
cifras protagonistas, redonda para todo lo demás.

### 3.3. Cambiar los diálogos del sistema por los del producto

En Metas y Hábitos, los menús de tres puntos y el borrar abren el alerta nativo
—que además no hace nada en web—. El sistema de componentes ya tiene hoja de
acciones y diálogo de confirmación propios. Es de los detalles que más gritan
«app genérica» porque rompe la coherencia justo cuando la persona confirma algo
importante.

### 3.4. Una cifra protagonista por pantalla

Inicio tiene el porcentaje en display y ordena el ojo de inmediato. Hábitos y
Progreso no tienen ninguna cifra que mande. La regla —una sola cifra grande por
pantalla, el resto en jerarquía menor— ordena sin agregar componentes. Si hay
dos cifras grandes, no hay ninguna.

---

## 4. Orden de trabajo

### Corte 1 — barato y visible (medio día)

- Dock del chat con presencia real (2.1).
- Copy del estado vacío reanclado al plan (2.2).
- Contador de caracteres sólo cerca del límite (2.5, primera mitad).
- Sugerencias duplicadas fuera (2.6).

**Criterio de aceptación:** al abrir el chat la mascota respira; al enviar un
mensaje cambia a pensando y después a hablando; nadie ve un contador con el
campo vacío; hay una sola propuesta de sugerencia en pantalla.

### Corte 2 — el que se nota

- Portada del chat con superficie de marca, bruma, mascota grande y grilla 2×2
  (2.3).
- Agrupación por día y adiós al avatar repetido (2.4).

**Criterio de aceptación:** una captura del chat vacío y una de un hilo de diez
mensajes se reconocen como Sui sin ver el nombre; el hilo no muestra diez
avatares.

### Corte 3 — coherencia

- «Ir al final» (2.7).
- Encabezado del chat sin texto destructivo (2.8).
- «Atardecer» cerrado en Metas, Hábitos, Agenda y Progreso, y diálogos propios
  (3.1 y 3.3).

**Criterio de aceptación:** las cinco pantallas principales comparten esquina,
sombra y radio; ninguna acción destructiva usa el alerta del sistema.

Las ideas 3.2 y 3.4 entran cuando se toque cada pantalla por otro motivo: son de
disciplina, no de sprint.

---

## 5. Lo que queda fuera a propósito

Para que no se cuele por la puerta de atrás:

- **Temas nuevos o paleta extendida.** El problema no es que falte color.
- **Ilustraciones nuevas.** Hay doodles; lo que falta es usarlos donde no están.
- **Reescribir la conversación como tarjetas.** El chat es texto; convertirlo en
  tarjetas lo vuelve un tablero y le quita la sensación de conversación.
- **Animación decorativa de fondo.** Compite con el streaming y gasta batería.
- **Cambiar la arquitectura del chat.** Nada de este documento toca la capa de
  datos ni la de streaming.

---

## 6. Cómo se valida

Nada de esto se da por bueno mirando el emulador. Cada corte se revisa en
Android real, y en la revisión se mira:

1. **Modo claro y oscuro.** La bruma y la portada tienen opacidades distintas por
   esquema; hay que verlas las dos.
2. **Reduce motion activo.** La mascota tiene que quedar quieta pero legible, sin
   estados intermedios raros.
3. **ES y EN.** Los textos nuevos del vacío en los dos idiomas, mirando que el
   layout no se rompa con el inglés más largo.
4. **Letra grande del sistema.** Los chips y la grilla de sugerencias son lo
   primero que se rompe.
5. **Conversación con streaming real.** Los estados de la mascota se miran en una
   respuesta larga, no en una de dos líneas.

Y al cerrar cada corte, la verificación del repo: `npm run check` en verde.
