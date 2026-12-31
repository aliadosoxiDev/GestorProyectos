# Un solo chat con Hugo: Ideación entra en los hilos del proyecto

Propuesta del 24 de diciembre de 2026. Desarrolla la fase E3 de
[Escritorio del proyecto](2026-12-escritorio-del-proyecto.md) y completa la C5 de
[Hugo conversacional](2026-12-hugo-conversacional.md), que juntó Consultas, Estructuración y
Formulación pero dejó aparte el hilo del ideador. Las fases U1 y U2 están en producción desde el 25 de
diciembre de 2026. Lo pendiente está en [Qué falta](#qué-falta). U3 no está implementada.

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

## Decisiones

1. **Un chat principal por proyecto.** Un proyecto nuevo conserva el de Ideación en todas las etapas.
   En uno existente que ya tenga varios, el principal es el de la etapa más avanzada, para no moverle
   el chat a nadie. Los demás quedan en la lista.
2. **La etapa sale del proyecto y no del hilo.** Decide qué contexto lee Hugo primero y qué sugiere.
   `hilos.fase` queda como dato de dónde se abrió.
3. **El motor que queda es `responderEnFase`.** Ya atiende la mayor parte de los casos y no necesita la
   segunda llamada de cierre, que se elimina.
4. **Idear y rehacer la idea van con tarjeta.** Es trabajo de varios minutos, como redactar. El botón
   **Idear** se conserva como atajo.
5. **La ficha aprobada no se cambia en su sitio**, salvo el nombre mientras el proyecto sigue en
   Ideación (decidido el 2026-12-27). Después de Ideación, los datos vigentes viven en el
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

## Fase U2: un solo motor (hecha)

En producción desde el 25 de diciembre, con la migración `0088` aplicada antes que el código. Cómo funciona
está en [Agentes de fase](../producto/agentes-de-fase.md) e [Ideación](../producto/ideacion.md).

| Entrega | Commit | Qué dejó |
|---|---|---|
| Motor común en Ideación | `01788b1` | Ideación contesta con `responderEnFase`, sin la segunda llamada que clasificaba el turno |
| Datos | `47aa969` | `mensajes_fase` guarda la versión de la idea, y el cambio de la ficha se guarda y se deshace como los demás |
| Motor con tarjetas | `8ee0e2f` | `conversar-fase` atiende Ideación. Idear, rehacer y aprobar la idea los confirma una persona |
| Pantalla | `543bf02` | `AgenteFase` muestra las corridas, las preguntas y el resultado. Se retiró `AgenteIdeacion` |

Lo medido, con `pnpm eval:chat --fase ideacion`:

| Qué se midió con DeepSeek | Motor anterior | Primera parte | Con tarjetas |
|---|---|---|---|
| Contestar, cambiar la ficha o rehacerla | 26 de 27 | 27 de 27 | 27 de 27 |
| Datos del expediente | 18 de 18 | 18 de 18 | 27 de 27 |
| Proponer la aprobación | no existía | no existía | 10 de 10 |

Los casos están en `test/fixtures/ideacion-decisiones-risaralda.json` y
`test/fixtures/ideacion-risaralda.json`. Después de medir se agregó la regla de ZOMAC, que solo aplica antes
de tener idea y no se midió con DeepSeek.

Lo que se aprendió en el camino:

- Un botón sugerido junto a una tarjeta manda un mensaje, y con eso la tarjeta vence. Se quitan los que
  piden confirmar.
- Con la tarjeta a la vista, el botón de aprobar o idear de abajo se oculta para no repetirla.
- Antes de tener ficha, Hugo afirmó que un municipio no era ZOMAC sin haberlo mirado. Ahora no lo afirma ni
  lo niega si la ficha no lo trae.
- La prueba a mano encontró lo que las mediciones no: [las citas con
  página](../incidentes/2026-12-citas-con-pagina-sin-cotejar.md) y [la memoria que daba por hecho lo no
  confirmado](../incidentes/2026-12-memoria-daba-por-hecho-lo-que-no-quedo.md).

## Qué falta

1. **Probar en producción**, con DeepSeek: preguntar, cambiar y deshacer, aprobar con la tarjeta y pasar a
   Estructuración. Tampoco se ha visto en pantalla responder las preguntas que Hugo hace al idear, ni
   deshacer un cambio guardado en el chat anterior.
2. **Quitar de la pantalla lo que esperaba respuesta en el chat anterior**: `detenerRespuestaHugo` y
   `ajusteEnCamino`. La función `conversar-idea` se borró el 31 de diciembre, sin corridas en curso, y
   `mensajes_hilo` ya no recibe mensajes. Conviene hacerlo al partir `agente-fase.tsx`. Leer y deshacer
   los cambios viejos de `mensajes_hilo` debe seguir funcionando hasta la U3.
3. **Probar el chat único con dos o tres personas del equipo** en un proyecto real.
4. **La U3**, si las lecturas dobles estorban.

## Fase U3: una sola tabla

Copiar `mensajes_hilo` a `mensajes_fase` conservando los ids, comprobar que el conteo por hilo
coincide y quitar las lecturas dobles. La tabla vieja se borra en una migración posterior, con la
copia ya comprobada en producción. Si las lecturas dobles no estorban, U3 puede esperar.

## Cómo se comprueba

- `pnpm eval:chat` antes y después de cada cambio del motor, con los casos del expediente y con `--fase ideacion`, y
  **también con DeepSeek**, que es el modelo de producción. Ya tuvo problemas en este hilo
  ([sin herramientas](../incidentes/2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md) y
  [respuesta descartada](../incidentes/2026-12-respuesta-descartada-por-herramienta-final.md)).
- Los casos de decisión: un cambio pequeño edita la ficha, un cambio de proyecto propone otra versión
  y una pregunta no hace ninguna de las dos.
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

- Rehacer la idea pide tarjeta siempre. Falta ver con el uso si estorba cuando el equipo ya lo pidió.
