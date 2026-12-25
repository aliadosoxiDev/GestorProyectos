# Un solo chat con Hugo: Ideación entra en los hilos del proyecto

Propuesta del 24 de diciembre de 2026. Desarrolla la fase E3 de
[Escritorio del proyecto](2026-12-escritorio-del-proyecto.md) y completa la C5 de
[Hugo conversacional](2026-12-hugo-conversacional.md), que juntó Consultas, Estructuración y
Formulación pero dejó aparte el hilo del ideador. La fase U1 está hecha y falta probarla con el equipo.
De U2 está hecha la primera parte. U3 no está implementada.

## Meta

La persona abre un proyecto y habla con Hugo en un chat que sigue siendo el mismo desde la primera
pregunta hasta declararlo listo. Idear, cambiar la ficha y validarla son herramientas de ese Hugo,
como evaluar o redactar. Puede abrir otros chats para separar temas, pero la etapa nunca la obliga
a cambiar de chat.

## Cómo estaba antes de U1

- Los hilos de las tres etapas ya viven en la tabla `hilos`. Lo separado son los mensajes:
  `mensajes_hilo` en Ideación y `mensajes_fase` en las otras dos.
- Al salir de Ideación, el marco del proyecto cambia `AgenteIdeacion` por `AgenteFase`, que no carga
  los hilos de la idea. El equipo llega a un chat vacío, y los anteriores se consultan desde la
  cabecera del panel.
- Hay un hilo principal por etapa, no uno por proyecto. Pasar de Estructuración a Formulación
  también cambia de chat principal, aunque el anterior siga en la lista.
- Hay dos motores. `responderEnFase` atiende Estructuración, Formulación y también las preguntas de
  Ideación antes de que haya una idea. Con la idea propuesta contesta `responderEnHilo`.

### Qué tiene de propio el motor de la idea

| Pieza | Qué hace | A dónde va |
|---|---|---|
| `editarFicha` | Cambia la ficha en revisión y se puede deshacer | Herramienta común, con un tipo nuevo de `EdicionFase` |
| `validarFicha` | Pasa la ficha por el validador, una vez por turno | Herramienta común |
| Ajuste | Lanza otra versión de la idea. Sale de una segunda llamada al modelo que clasifica la respuesta | Acción con tarjeta |
| Hallazgos | Datos de internet que se suman al informe de la investigación. Salen de la misma segunda llamada | Herramienta que los anota |
| Cuentas de la idea | Respaldan cifras de la ficha entre turnos | Se guardan igual, desde el motor común |
| Versión de la idea | Cada mensaje dice sobre qué versión se escribió | Columna opcional del mensaje |

Las herramientas propias no exigen un chat aparte: Estructuración y Formulación también tienen las
suyas y cada una revisa si su artefacto se puede cambiar.

## Decisiones propuestas

1. **Un chat principal por proyecto.** Un proyecto nuevo conserva el de Ideación en todas las etapas.
   En uno existente que ya tenga varios, el principal es el de la etapa más avanzada, para no moverle
   el chat a nadie. Los demás quedan en la lista.
2. **La etapa sale del proyecto y no del hilo.** Decide qué contexto lee Hugo primero y qué sugiere.
   `hilos.fase` queda como dato de dónde se abrió.
3. **El motor que queda es `responderEnFase`.** Ya atiende la mayor parte de los casos y no necesita la
   segunda llamada de cierre, que se elimina.
4. **Idear y rehacer la idea van con tarjeta.** Es trabajo de varios minutos, como redactar. El botón
   **Idear** se conserva como atajo.
5. **La ficha aprobada no se cambia en su sitio.** Después de Ideación, los datos vigentes viven en el
   modelo MGA y Hugo los corrige ahí. Si el cambio invalida la idea, propone volver de etapa y dice
   qué se pierde.
6. **Los compromisos no cambian.** Aprobar la idea lo confirma una persona. Pasar a Estructuración
   sigue por el asistente que completa la clasificación.

## Fase U1: el chat continúa al cambiar de etapa (hecha)

Es lo que más nota el usuario. No toca el esquema ni el motor de la idea.

- El marco del proyecto le pasa a `AgenteFase` los hilos de las tres etapas y los mensajes de las dos
  tablas, ordenados por fecha. Lo de Ideación se muestra con sus mismas entradas (corridas, preguntas,
  dictámenes y mensajes), sin botones. Solo para que Hugo lo relea se convierte a la forma común.
- `resolverHilo` (`features/agentes/actions.ts`) acepta un hilo de cualquier etapa del mismo proyecto.
  Lo nuevo se escribe en `mensajes_fase`, aunque el hilo sea de Ideación.
- `asegurarHiloProyecto` devuelve el principal que ya exista según la decisión 1, y solo crea uno si
  no hay ninguno.
- `conversar-fase` lee el historial de las dos tablas, y toma la etapa del estado del proyecto.
- Cada mensaje guarda su etapa en `datos`, sin migración, y el hilo marca con una línea dónde cambió.
- Se retira el acceso a los hilos de la idea en la cabecera del panel.

Lo que se rompe si no se atiende:

- `obtenerTurno` escoge la tabla por la etapa del hilo. Con mensajes de las dos en un mismo hilo, la
  memoria del proyecto dejaría de actualizarse sin avisar. Debe buscar en ambas.
- `agregarMensajeFase` mira solo el último mensaje de su tabla. Si alguien aprueba la idea mientras
  Hugo contesta, podrían quedar dos respuestas en curso en el mismo hilo.
- Un proyecto puede volver a Ideación a mano. `AgenteIdeacion` también debe mostrar lo que se escribió
  después, o parecería que se borró.
- `AgenteFase` se monta de nuevo al cambiar de etapa por su `key`, y se pierde lo que se estaba
  escribiendo.

**Condición de cierre:** al aprobar la idea y pasar a Estructuración, la persona sigue en el mismo
chat, con lo anterior arriba, y Hugo contesta usando lo que se acordó antes. La memoria se
actualiza y volver a Ideación no esconde mensajes.

**Después de U1 se prueba** con dos o tres personas del equipo en un proyecto real, antes de U2.

## Fase U2: un solo motor

Va en dos partes. **La primera está hecha**: Ideación contesta con `responderEnFase`, sin la segunda
llamada, y el ajuste, las opciones y los hallazgos salen de herramientas
(`features/agentes/server/conversar-idea.ts`). Los mensajes, los eventos y la pantalla no cambiaron. Con
DeepSeek acertó 27 de 27 decisiones (el motor anterior, 26 de 27) y 18 de 18 datos, igual que antes.
Falta la segunda: lo de esta lista que toca la base, las tarjetas y la pantalla. Va en tres entregas:

1. **Datos, hecha.** `mensajes_fase` guarda la versión de la idea, el cambio de la ficha es un tipo de
   `EdicionFase` que se guarda y se deshace como los demás, y la siguiente versión de la idea lee las
   dos tablas. La migración `0088` va a producción **antes** que el código:
   las consultas del chat ya piden la columna nueva.
2. **Motor.** `conversar-fase` contesta también en Ideación, con las acciones `idear` y `aprobar_idea`. Hecha
   en local.
   - Idear, rehacer y aprobar la idea quedan como una tarjeta que confirma una persona. Hugo no propone
     aprobar si el dictamen deja observaciones graves, y dice que pasar a Estructuración es otro paso.
   - Junto a una tarjeta se quitan los botones que la confirman: mandaban un mensaje y la dejaban vencida.
   - Medido con DeepSeek: 27 de 27 decisiones, 27 de 27 datos y 10 de 10 al aprobar. Con Qwen, 6 de 6.
3. **Pantalla, hecha en local.** `AgenteFase` muestra las corridas de la idea, las preguntas de Hugo y el
   resultado, con los botones de `controles-ideacion.tsx`. `AgenteIdeacion` y `escribirAHugo` se
   retiraron. `conversar-idea` queda registrada solo para los turnos en curso al desplegar: falta
   borrarla en un deploy posterior.

- Migración: `mensajes_fase` gana `ideacion_id`, opcional. Los mensajes nuevos de Ideación se escriben
  ahí y los viejos se siguen leyendo de `mensajes_hilo`.
- `herramientasProyecto` suma `editarFicha` y `validarFicha`, que se niegan con su motivo si la idea no
  está en revisión.
- `EdicionFase` gana el tipo `idea`. `cambiarEnSitio` la aplica en la transacción que guarda la
  respuesta y solo si la ficha es la que Hugo leyó, como hoy `agregarMensajeHilo`. Hay que conservar
  también el dictamen, las cuentas y el informe, que se guardan con ella.
- `AccionFase` gana `idear` y `aprobar_idea`, las dos con tarjeta. Los hallazgos los anota una
  herramienta, y el código conserva solo los de páginas consultadas en el turno.
- `obtenerInsumosIdeacion` lee la conversación previa y lo consultado de las dos tablas. Si no, la
  siguiente versión de la idea olvida lo que se habló.
- El avance de una corrida, las preguntas de Hugo y el resultado se muestran en `AgenteFase` como
  elementos del hilo. Se retira `AgenteIdeacion`.
- `conversar-idea` deja de recibir eventos y se borra en un deploy posterior, cuando no queden turnos
  en curso. Cambiarle los pasos a una función con corridas activas ya causó
  [un incidente](../incidentes/2026-12-ideacion-cortada-por-deploy.md).

**Condición de cierre:** todo lo que hoy se hace en el hilo de la idea se hace en el común, y la
medición de abajo no empeora.

## Fase U3: una sola tabla

Copiar `mensajes_hilo` a `mensajes_fase` conservando los ids, comprobar que el conteo por hilo
coincide y quitar las lecturas dobles. La tabla vieja se borra en una migración posterior, con la
copia ya comprobada en producción. Si las lecturas dobles no estorban, U3 puede esperar.

## Cómo se comprueba

- `pnpm eval:chat` antes y después de U2, con los casos del expediente y con `--fase ideacion`, y
  **también con DeepSeek**, que es el modelo de producción. Ya tuvo problemas en este hilo
  ([sin herramientas](../incidentes/2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md) y
  [respuesta descartada](../incidentes/2026-12-respuesta-descartada-por-herramienta-final.md)).
- Casos nuevos para U2: un cambio pequeño edita la ficha, un cambio de proyecto propone otra versión
  y una pregunta no hace ninguna de las dos. Es lo que hoy decide la segunda llamada.
- `pnpm test:db` para el bloqueo del hilo con mensajes en las dos tablas, la edición sobre una ficha
  que otro cambió y deshacer.
- A mano: recorrer un proyecto de Ideación a Formulación en un solo chat, y devolverlo.

## Riesgos

- **Más herramientas por turno.** Hugo podría elegir mal, sobre todo con DeepSeek. Si la medición baja,
  `editarFicha` y `validarFicha` se ofrecen solo mientras la idea esté en revisión.
- **Perder rigor en la ficha.** El motor de la idea tiene reglas propias sobre fuentes, dictamen y
  aprobación. Se pasan una por una, no se resumen.
- **Chats muy largos.** El historial que relee Hugo está acotado. Lo antiguo depende de la memoria del
  proyecto, y `buscarHilos` excluye el hilo abierto. Con un chat único debe poder buscar también en
  los mensajes de ese hilo que ya no relee. Va en U1.

## Preguntas abiertas

- ¿Rehacer la idea pide tarjeta siempre? Hoy un ajuste se lanza solo si el equipo lo pidió. La
  propuesta es que sí, y revisarlo con el uso.
- ¿Los chats secundarios de Ideación siguen abiertos para escribir en las otras etapas? La propuesta
  es que sí, como los demás.
