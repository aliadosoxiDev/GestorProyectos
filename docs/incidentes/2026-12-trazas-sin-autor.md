# Las trazas del chat no decían quién escribió

**Fecha:** encontrado el 2026-12-29 al revisar cómo usan Sara y Paula a Hugo
**Entorno:** producción
**Impacto:** 74 de los 116 turnos de chat del 10 al 29 de diciembre no se pueden atribuir desde Langfuse

## Síntoma

Los chats de cartera y de proyecto anteriores llevaban el usuario en la traza. Los hilos de etapa, que los
reemplazaron, no: solo el proyecto y la etapa. No se puede separar lo que pidió cada persona ni descartar las
pruebas propias.

## Causa

`responderEnFase` llama a `propagateAttributes` sin `userId`. El mensaje sí guarda su autor en `mensajes_fase`, pero no
llegaba hasta ahí.

## Solución

El autor del mensaje pasa a la traza en todas las etapas. Las trazas anteriores quedan como están: para esas, el
autor está en la base. El chat de Ideación de antes (`conversar-idea`) no se tocó.

## Al consultar Langfuse Cloud

- `GET /api/public/traces` ya no existe desde el 16 de noviembre de 2026. Se usa
  `GET /api/public/v2/observations` con `fromStartTime` y `toStartTime`, y se agrupa por `traceId`.
- El usuario, la sesión y el nombre de la traza solo llegan si `fields` incluye `trace_context`.
- Los turnos hasta la noche del 10 de diciembre no tienen texto. Los siguientes sí: producción está mandando el
  contenido. El código lo trata como una excepción para depurar, así que falta decidir si se queda encendido.
