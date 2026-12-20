# Ideación interrumpida por dos textos de la misma versión

El 19 de diciembre de 2026, en desarrollo local, una ideación con 222 documentos
comenzó a las 19:39:16 y falló a las 19:57:48, hora de Colombia. El hilo mostraba
32 búsquedas. La investigación quedó guardada y se completaron 39 de 49 lotes.
Hugo todavía no había propuesto un perfil.

## Diagnóstico

Inngest registró el fallo en `leer-lote-40` (numeración desde cero, tres pasos en
paralelo). Para la misma versión de D0542.pdf, el plan esperaba 9320 caracteres
y la base tenía 9284. Las huellas eran distintas. El último archivo entró a las
19:39:02 y no hubo reemplazos ni eliminaciones durante la lectura.

La extracción al subir y la extracción en línea podían leer el mismo PDF, obtener
transcripciones distintas y sobrescribirse. El plan conservaba el resultado en
memoria aunque otro proceso hubiera guardado uno distinto. Es una explicación
compatible con las huellas. Los registros no identifican qué proceso escribió
cada transcripción. También había una segunda discrepancia. El plan incluía
220 versiones y al terminar de calcular los SHA-256 quedaron 215 únicas.
La comprobación final habría rechazado esa diferencia.

## Corrección y recuperación

Las extracciones automáticas conservan en Postgres el primer texto válido para
esa versión del archivo y del extractor. Quien pierde la carrera lee el ganador
bajo el mismo bloqueo. La planificación agrupa de nuevo las copias después de
extraer. Se sigue rechazando una versión o un texto que cambie realmente.

Antes, un reintento creaba una ejecución sin los pasos de la anterior. Ahora se
guardan claves y posiciones por ideación. Véase [Reintentos](../producto/ideacion.md#reintentos).
Para este incidente se cotejaron las salidas locales de Inngest con el plan
recalculado. Se registraron el avance de la investigación y 11 de 15 lotes
de texto completados. Los otros cuatro no coincidían. Los 24 libros se pueden
volver a procesar localmente con el nuevo límite de filas.

## Si se repite

Comparar el paso fallido con la salida de `planear-lectura` por versión,
segmento, largo y huella. Revisar altas, reemplazos, eliminaciones y copias.
Contar pasos completados distintos, porque la traza puede repetirlos. Verificar
el informe y los avances en la base antes de reintentar desde Hugo. Evitar
copiar texto de los documentos a los registros.
