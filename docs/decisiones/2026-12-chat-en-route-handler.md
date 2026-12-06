# El chat del expediente corre en un route handler, no en Inngest

**Fecha:** diciembre de 2026.

## Decisión

El chat por proyecto (`POST /api/proyectos/[id]/chat`) llama al modelo desde un route handler con
streaming, no desde una función de Inngest. Es una excepción a la regla "trabajo con IA o largo →
Inngest". La otra es [la lectura del expediente al crear un proyecto](2026-12-lectura-expediente-en-route-handler.md).

El chat de cartera de la página de inicio (`POST /api/chat`) sigue la misma decisión: es el mismo
asistente sin proyecto, sobre todos.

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

## Chat de cartera

En vez del expediente, el primer mensaje lleva un resumen de cada proyecto (datos, estado en el
tablero, nombres de documentos y conteo de veredictos de la última evaluación vigente) y el índice
de la biblioteca de todas las modalidades. El detalle de un proyecto se trae bajo demanda con la
herramienta `consultarProyecto`. No lee el contenido de los documentos: para eso está el chat del
proyecto. Sus conversaciones se guardan con `proyecto_id` nulo.

## Código

- Rutas: `src/app/api/proyectos/[id]/chat/route.ts` y `src/app/api/chat/route.ts` (cartera)
- Respuesta y persistencia: `src/features/chat/server/responder.ts`
- Contexto y herramientas de cartera: `src/features/chat/server/cartera.ts`
- Esquema: `src/db/schema/conversaciones.ts`
- Panel: `src/features/chat/components/chat-oxia.tsx`, y en el inicio `src/features/chat/components/chat-flotante.tsx`
