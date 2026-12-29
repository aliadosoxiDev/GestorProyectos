# El equipo corrigió sedes y equipos tres veces y las cifras quedaron solo en la tarjeta de la idea

**Fecha:** 2026-12-29, encontrado ese día al revisar las trazas de Langfuse
**Entorno:** producción
**Impacto:** la dotación TIC de Risaralda (ID MGA 1897046)

## Síntoma

A las 11:12 el equipo subió la V3 del contexto y Hugo dejó una tarjeta para rehacer la idea. La confirmaron a
las 11:18 y a las 11:21 ya estaban corrigiendo sus datos. Siguieron tres rondas, con 6, 8 y 2 puntos, y
confirmaron la última tarjeta a las 11:26.

Entre lo corregido había sedes, equipos y el papel de Balboa. Hugo no propuso ningún cambio de alcance en esos
turnos. Dijo que "conviene definirlo en el alcance" y habló de un "alcance confirmado" que no existía: la
carpeta Alcance del proyecto estaba vacía.

## Causa

- **Con el alcance vacío, Hugo no recibía nada sobre él.** `contextoAlcance` devolvía un texto vacío, así que las
  reglas le hablaban de un alcance vigente y nada le decía que no lo había.
- **Las herramientas para idear no miraban el alcance.** Las cifras quedaban en las indicaciones, que solo lee el
  ideador. El presupuesto, los formatos y los certificados no se enteran.
- **La tarjeta no dejaba revisar.** Mostraba un párrafo de miles de caracteres en un recuadro con barra, sin
  separar qué cambiaba. Corregir un dato obligaba a escribirle a Hugo y esperar otra tarjeta.

## Solución

- Hugo recibe `ALCANCE SIN DEFINIR` cuando nadie lo ha definido.
- `proponerIdear` y `rehacerIdea` preguntan si el pedido cambia el alcance. Si lo cambia y no hay una propuesta por
  confirmar, devuelven la llamada una vez para que lo proponga primero (`agentes/server/proponer-idea.ts`).
- La tarjeta muestra cada dato con lo de hoy, cómo queda y la fuente. Se corrige ahí mismo y las correcciones se
  suman al final de las indicaciones como las que mandan.
- Si el alcance espera confirmación, o falta el listado para proponerlo, la tarjeta lo dice.

Se midió con DeepSeek sobre copias de la base local con el alcance vacío, con
`test/fixtures/ideacion-alcance-risaralda.json`. Con el código anterior, 0 de 2 corridas propusieron el alcance.
Con el nuevo, 2 de 3 dejaron el alcance propuesto y la tarjeta. La otra no dejó ninguna: preguntó si Santuario
volvía al proyecto, porque las cifras pedidas chocaban con la ficha. Son pocas corridas.

## Lo que queda abierto

- **El proyecto de producción sigue sin alcance.** Hay que pedirle a Hugo que lo proponga con los listados y
  confirmarlo en la carpeta.
- **Una propuesta sin confirmar no se puede corregir.** Para llegar a 694 portátiles, Hugo cargó el libro de 700 y no
  pudo sacar la sede que sobra: el cambio puntual solo conoce lo confirmado. Hoy toca confirmar y pedir el
  segundo cambio.
- Falta ver la tarjeta nueva usada por Sara y Paula.

## Lo que enseñó

- **Un estado vacío también se le dice al modelo.** Si solo recibe las reglas, supone que el dato existe.
- **Lo que una persona debe confirmar se muestra dato por dato.** Un texto largo se confirma sin leer.
