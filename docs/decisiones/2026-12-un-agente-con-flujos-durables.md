# Un solo agente que conversa y flujos fijos, sin orquestador de subagentes

Decisión vigente desde diciembre de 2026. Cómo funciona está en
[Los agentes](../arquitectura/agentes.md).

## Contexto

Hugo atiende todo el proyecto con un solo motor y muchas herramientas. Había que decidir si se
seguía así o se pasaba a un orquestador que delegara en subagentes por tema.

## Decisión

- Se mantiene un solo agente en la conversación. El trabajo largo sigue en funciones de Inngest,
  donde el orden lo pone el código.
- A Hugo se le ofrecen solo las herramientas que sirven en el estado del proyecto.

## Por qué

- El proceso MGA es conocido y tiene que poder revisarse. Con pasos fijos se sabe qué corrió, se
  reintenta solo lo que falló y una persona aprueba en puntos definidos.
- Un orquestador suma llamadas al modelo y más lugares donde perder contexto.
- La medición no mostró que Hugo confundiera las herramientas, que habría sido la razón para
  repartirlas.

## Lo medido

El 26 de diciembre de 2026, con DeepSeek V4.1 Flash y los 10 casos de
`test/fixtures/herramientas-estructuracion-risaralda.json`, dos veces cada uno. El proyecto estaba en
Estructuración, sin presupuesto ni documento técnico.

| | Todas las herramientas | Solo las que sirven |
|---|---|---|
| Correctas | 19 de 20 | 20 de 20 |
| Llamadas rechazadas | 8 | 0 |
| Pasos por turno | 2,75 | 2,2 |
| Tokens de entrada por turno | 173.040 | 133.437 |

La diferencia en aciertos es de una sola respuesta y no prueba nada. La mejora está en los rechazos y
los tokens: cada llamada rechazada gastaba un paso, que relee todo el contexto. Una respuesta de la
segunda columna se recalificó: decía «no existen» y el caso solo aceptaba «no existe».

Este proyecto es el caso más favorable. En uno avanzado sirven casi todas las herramientas y el
ahorro será menor.

## Cuándo revisarla

- Si los turnos empiezan a llegar al tope de 16 pasos por leer muchos documentos. Ahí tendría sentido
  un subagente que solo lea y le devuelva a Hugo un resumen con citas.
- Si `pnpm eval:chat` muestra que Hugo elige mal entre herramientas que sí están disponibles.
