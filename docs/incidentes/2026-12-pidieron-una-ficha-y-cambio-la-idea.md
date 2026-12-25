# 2026-12 Pidieron una ficha para una reunión y Hugo cambió la idea del proyecto

**Fecha:** 22 de diciembre de 2026, producción, hilo de Ideación.
**Estado:** corregido en producción el 25 de diciembre. Falta que el equipo repita el pedido.

## Qué vivió el equipo

En la reunión de seguimiento contaron que el día anterior necesitaban con urgencia «una fichita» para
mostrar en una reunión con otra entidad, y no la alcanzaron a tener porque Hugo no les entendió. La otra
entidad sí llevó su presentación. También contaron que los términos de referencia para cotizar se
estaban haciendo en Claude, por fuera de Hugo.

El problema de fondo no era el PDF ni el Word, que ya existían: era no poder contar con Hugo para un
documento urgente.

## Qué pasó en el chat

El reclamo no traía hora ni proyecto. El hilo que coincide es este, en el chat de un proyecto de dotación
tecnológica:

| Hora | Quién | Qué pasó |
|---|---|---|
| 9:39 | Equipo | Pide «estructura una ficha técnica de lo que se propondría desarrollar», con mobiliario en el 30 % de las sedes |
| 9:42 | Hugo | Mete el mobiliario en la idea, cambia nombre, objetivos y costo, la valida y genera el documento |
| 9:46 | Equipo | Aclara que son dos proyectos diferentes |
| 9:48 | Hugo | Quita el mobiliario de la idea y responde con alertas del presupuesto |
| 9:49 | Equipo | Repite que es un proyecto solo de mobiliario |
| 9:52 | Hugo | Entrega la ficha que servía |

Fueron 13 minutos y tres respuestas de entre 110 y 180 segundos. No hubo error guardado: los archivos se
generaron en el primer turno y en el tercero.

## Causa

1. **«Ficha» nombra dos cosas.** En Ideación es el perfil de la idea y también un documento para mostrar.
   Las instrucciones explicaban cómo cambiar el perfil, y ninguna decía que pedir un documento no
   autoriza a cambiarlo.
2. **Nada pedía entregar primero.** Hugo cambió, validó y comentó la idea antes de llegar al documento, y
   la respuesta empezaba por los cambios y no por la ficha.
3. **Los términos de referencia no salían del chat.** Tampoco había cómo generar un Excel con
   fórmulas y celdas para que el proveedor lo llene.

## Qué se hizo

- `REGLAS_DOCUMENTOS` pide entregar en el mismo turno y no cambiar la idea por un documento: el alcance
  distinto va en el documento y el cambio se ofrece en la respuesta (`b71e84f` y `9813878`).
- La ficha para mostrar sale en una página, y si falla el PDF queda el Word.
- La carta y el Excel para cotizar salen del chat como copia de trabajo, con `generarExcel`.
- Los Excel con cientos de filas del expediente salen con `ejecutarCodigo`, encendido en producción el 25
  de diciembre.

El detalle vigente está en [Documentos de Hugo](../producto/documentos-de-hugo.md).

## Cómo se comprobó

Con DeepSeek en local, sobre el proyecto equivalente con la idea en revisión
(`pnpm eval:chat --fase ideacion`, con `enRevision`):

| Pedido | Resultado |
|---|---|
| El mensaje original, con las dos correcciones | 2 de 2 sin tocar la idea, en 27 y 30 segundos |
| Una fichita para una reunión | Una página, en 10 segundos |
| Cambiar el nombre del proyecto | Sí cambia la idea, como debe |

## Sin confirmar

- Que el hilo de las 9:39 sea el mismo caso que contaron en la reunión. Coinciden el pedido y la confusión
  entre mobiliario y dotación tecnológica.
- Que la ficha les sirva como la necesitan: falta que repitan el pedido en producción.

## Para otra vez

- Una respuesta sin error también puede ser una falla. Para ubicar un reclamo del equipo, leer el hilo
  completo y mirar si el mensaje siguiente corrige a Hugo.
- Pedir la hora y el proyecto apenas el equipo reporta: sin eso hubo que buscar en todos los hilos.
