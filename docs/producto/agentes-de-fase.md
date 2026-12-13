# Agentes de Estructuración y Formulación: hilos con Hugo

En Estructuración y Formulación el panel derecho de Hugo funciona igual que el del ideador: el
*Agente evaluador* y el *Agente formulador* son hilos de conversación, no tarjetas con un botón y
pasos fijos. El equipo le pregunta a Hugo, le pide que busque o lea algo, y le pide que lance la
evaluación, el presupuesto o la redacción del documento desde la misma conversación. El código vive
en `features/agentes/`.

## El hilo

- Como en Ideación, cada fase tiene un **hilo principal** y el equipo abre otros desde el selector
  de arriba del panel (`SelectorHilos`). Los hilos son del equipo: todos los ven y escriben en ellos.
  Van en la tabla `hilos` con su fase y sus mensajes en `mensajes_fase`, aparte de `mensajes_hilo`
  porque no cuelgan de una versión de la idea.
- El componente es `AgenteFase` (`features/agentes/components/agente-fase.tsx`) y usa las mismas
  piezas que el ideador (`features/ideacion/components/piezas-hilo.tsx`): burbujas del equipo,
  respuestas de Hugo en Markdown, la línea plegada con lo que hizo y las respuestas sugeridas bajo
  su última respuesta.
- Sobre el compositor va el **estado de la etapa** en una línea (`features/agentes/etapa.ts`): lo
  que corre ahora (evaluando, armando el presupuesto, redactando y en qué paso), el resultado que
  espera una decisión y, al empezar un hilo, atajos para mandarle a Hugo con un clic ("Evalúa el
  expediente", "Redacta el documento").
- Cuando la evaluación o el documento esperan revisión, los botones para **aprobar** (y en
  Estructuración, **rechazar**) quedan junto al compositor. Lo escrito en el compositor va como nota
  de la revisión. Pedir ajustes al documento se le dice a Hugo en el hilo: él lanza la versión nueva.
- Fuera de su etapa el hilo queda de consulta y el compositor se cierra.

## Lo que hace Hugo en un turno

`escribirAHugoEnFase` guarda el mensaje y manda `fase/mensaje`. La función de Inngest
`conversar-fase` (`inngest/functions/conversar-fase.ts`) contesta con el motor
`responderEnFase` (`features/agentes/server/conversar-fase.ts`), que comparte lo del ideador:

- La respuesta se ve crecer en vivo por el canal `hilo-fase:<hiloId>` (`features/agentes/canal.ts`)
  y `RespuestaEnVivoFase` la muestra con lo que va leyendo y buscando.
- Herramientas comunes: búsqueda en internet (hasta 4 por turno), la biblioteca de Aliados Oxi
  (`buscarEnReferencia`, `leerReferencia`), la calculadora (`calcular`), el expediente
  (`leerDocumentoExpediente`, en tramos y con el texto que se extrajo al subir cada documento) y
  `sugerirRespuestas`, con hasta 3 respuestas para el siguiente paso.
- Un turno tiene hasta 16 pasos y en el último ya no puede usar herramientas. Si termina sin texto,
  una segunda llamada sin herramientas le pide la respuesta. Una respuesta cortada por el tope de
  salida no se reintenta.
- Mientras contesta, el botón de enviar se vuelve **Detener** (`detenerRespuestaEnFase`): queda una
  respuesta detenida en el hilo, el turno corta el modelo y no guarda ni lanza nada.
- Los turnos de un proyecto van de a uno, y mientras Hugo contesta en un hilo no se puede escribir
  otro mensaje en ese hilo (`agregarMensajeFase` bloquea la fila del hilo). Si Hugo contesta después
  de que el equipo escribió otra cosa, la respuesta se descarta.

Cada fase pone sus instrucciones, su contexto y sus herramientas:

| Fase | Contexto | Herramientas propias |
|---|---|---|
| Estructuración (`server/agente-estructuracion.ts`) | ficha, lista del expediente, la última evaluación (lo que no cumple, riesgos y si quedó desactualizada), el presupuesto y el cronograma, índice de la biblioteca | `leerRequisitos` (justificación, soportes y comprobaciones de cada requisito), `evaluarExpediente`, `armarPresupuesto` |
| Formulación (`server/agente-formulacion.ts`) | ficha, lista del expediente, lo aprobado en Estructuración, el documento técnico (estado, dictamen del validador, índice de capítulos con su largo y datos por confirmar), índice de la biblioteca | `leerCapitulo`, `redactarDocumento` |

## Lanzar desde el hilo

Las herramientas de acción no lanzan nada: revisan si se puede (`motivoParaNoEvaluar`,
`motivoParaNoArmar`, `motivoParaNoRedactar`) y dejan la acción anotada en la respuesta. Hugo solo
las usa si el equipo lo pide o lo confirma. `conversar-fase` guarda la respuesta y, en otro paso, la
lanza con `lanzarAccionFase` (`features/agentes/server/lanzar-accion.ts`), con quien escribió el
mensaje como quien la pidió. Así una respuesta detenida o descartada no deja nada corriendo. El
mensaje guarda en `accion` si se lanzó o por qué no, y el hilo lo muestra bajo la respuesta.

- **Evaluar**: si nada de lo que lee el evaluador cambió desde la última evaluación (misma huella),
  la herramienta se lo dice a Hugo y solo la repite con `forzar` si el equipo insiste.
- **Armar el presupuesto**: conserva lo que el equipo corrigió a mano, como desde el botón.
- **Redactar**: `indicaciones` es la instrucción para el formulador, completa y con las fuentes. Si
  el documento espera revisión, queda con ajustes pedidos y la versión nueva parte de él
  (`redactarDocumento` en `features/formulacion/server/lanzar-formulacion.ts`).

Los botones de la columna central (*Evaluar completitud*, *Redactar con Hugo*, *Armar presupuesto*)
siguen lanzando lo mismo con las mismas funciones de `server/`.

## Pendiente

Hugo no cambia todavía una parte del documento o del presupuesto en su sitio: todo cambio al
documento es una versión nueva, y una cifra del presupuesto la corrige el equipo en la tabla. Ver
[Agentes de fase con hilos](../planes/2026-12-agentes-de-fase-con-hilos.md).
