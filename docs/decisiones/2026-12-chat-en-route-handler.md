# El chat del expediente corre en un route handler, no en Inngest

**Fecha:** diciembre de 2026.

## Decisión

El chat por proyecto (`POST /api/proyectos/[id]/chat`) llama al modelo desde un route handler con
streaming, no desde una función de Inngest. Es la única excepción a la regla "trabajo con IA o
largo → Inngest".

## Por qué

- Un chat se lee mientras se escribe. Inngest corre en segundo plano y devuelve el resultado al
  final; para un turno de chat eso significa una pantalla muda de 20 a 60 segundos.
- Un turno es una sola llamada al modelo, sin pasos que reintentar ni pausas humanas, que es lo
  que justifica Inngest en la evaluación de completitud.

## Cómo se cubre lo que Inngest daba

- **Duración**: `maxDuration = 300` en la ruta.
- **Que la respuesta no se pierda si la persona cierra la pantalla**: `consumeSseStream` consume
  una copia del stream en el servidor y `after()` mantiene viva la función hasta que la respuesta
  queda guardada en `mensajes_chat`.
- **Fallos**: si el modelo no escribe nada, se guarda un aviso en lugar de una burbuja vacía, para
  que el historial no quede con un hueco.

## Contexto completo, sin RAG

Cada turno manda el expediente entero (PDF e imágenes tal cual) con un punto de caché al final de
los documentos y otro al final del historial. Un expediente cabe en el contexto del modelo (el
límite de 30 MB por petición es el mismo de la evaluación), las respuestas ven todos los
documentos a la vez y, desde la segunda pregunta, el expediente se relee del caché. RAG queda
para cuando haga falta (ver [el plan de siguientes fases](../planes/2026-12-chat-expediente-siguientes-fases.md)).

## Código

- Ruta: `src/app/api/proyectos/[id]/chat/route.ts`
- Respuesta y persistencia: `src/features/chat/server/responder.ts`
- Esquema: `src/db/schema/conversaciones.ts`
- Panel: `src/features/chat/components/chat-proyecto.tsx`
