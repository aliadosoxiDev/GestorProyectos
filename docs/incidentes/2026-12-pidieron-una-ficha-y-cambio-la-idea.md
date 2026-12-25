# 2026-12 Pidieron una ficha para una reunión y Hugo cambió la idea del proyecto

**Fecha:** 22 de diciembre de 2026, producción, hilo de Ideación.

## Qué pasó

El equipo pidió «estructura una ficha técnica de lo que se propondría desarrollar», con mobiliario en
el 30 % de las sedes, dentro del chat de un proyecto de dotación tecnológica. Hugo entendió que debía
ampliar el alcance: cambió la idea, la validó y generó además el documento. Tardó 180 segundos.
El equipo aclaró dos veces que eran proyectos distintos. La ficha que servía salió 13 minutos después
del primer mensaje, tras tres respuestas de entre 110 y 180 segundos.

No falló el PDF ni hubo error guardado: los archivos se generaron en el primer turno y en el tercero.

## Causa

En Ideación, «ficha» nombra el perfil de la idea y también un documento para mostrar. Las
instrucciones de Ideación explicaban cómo cambiar el perfil, y ninguna decía que pedir un documento
no autoriza a cambiarlo.

## Qué se hizo

- `REGLAS_DOCUMENTOS` pide entregar primero y no cambiar la idea por un documento: el alcance distinto
  va en el documento y el cambio se ofrece en la respuesta.
- La ficha para mostrar sale en una página. Ver [Documentos de Hugo](../producto/documentos-de-hugo.md).

El mensaje original se repitió con DeepSeek en local, sobre el proyecto equivalente con la idea en
revisión (`pnpm eval:chat --fase ideacion`, con `enRevision`).

## Para otra vez

Una respuesta sin error también puede ser una falla. Para ubicar un reclamo del equipo, leer el hilo
completo y mirar si el mensaje siguiente corrige a Hugo.
