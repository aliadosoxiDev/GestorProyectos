# El chat de cartera corre en un route handler, no en Inngest

**Fecha:** diciembre de 2026.

## Decisión

El chat de cartera de la página de inicio (`POST /api/chat`) llama al modelo desde un route
handler con streaming, no desde una función de Inngest. Es una excepción a la regla "trabajo con IA
o largo → Inngest". La otra es [la lectura del expediente al crear un proyecto](2026-12-lectura-expediente-en-route-handler.md).

Dentro de un proyecto ya no hay chat aparte: Hugo contesta en los hilos del proyecto, que sí
corren en Inngest y publican la respuesta en vivo por un canal (ver
[los hilos con Hugo](../producto/agentes-de-fase.md)). Un hilo lo ve todo el equipo y Hugo puede
cambiar el proyecto desde ahí, así que la respuesta tiene que quedar guardada aunque nadie tenga
la pantalla abierta. Las consultas que cada persona tuvo en el chat de proyecto que había antes
siguen guardadas en `mensajes_chat`, privadas y de solo lectura.

## Por qué

- Un chat se lee mientras se escribe. Inngest corre en segundo plano y devuelve el resultado al
  final; para un turno de chat eso significa una pantalla muda de 20 a 60 segundos.
- Un turno es una sola llamada al modelo, sin pasos que reintentar ni pausas humanas, que es lo
  que justifica Inngest en la evaluación de completitud.

## Cómo se cubre lo que Inngest daba

- **Duración**: `maxDuration = 300` en la ruta. Desde los 230 segundos el turno ya no consulta más y contesta con lo
  que tenga, porque al cortarse la ruta se perdería la respuesta.
- **Que la respuesta no se pierda si la persona cierra la pantalla**: `consumeSseStream` consume
  una copia del stream en el servidor y `after()` mantiene viva la función hasta que la respuesta
  queda guardada en `mensajes_chat`.
- **Detener**: como el servidor sigue aunque el navegador se desconecte, el botón deja en la base un
  mensaje en lugar de la respuesta (`data/respuesta-detenida.ts`). El turno lo busca cada 2 segundos,
  corta el modelo y guarda ahí lo que alcanzó a escribir. No se usa `req.signal`: cerrar la pantalla
  también cortaría la respuesta.
- **Fallos**: si el modelo no escribe nada, se guarda un aviso en lugar de una burbuja vacía, para
  que el historial no quede con un hueco.

## Contexto

El primer mensaje lleva un resumen de cada proyecto (datos, estado en el
tablero, nombres de documentos y conteo de veredictos de la última evaluación vigente) y el índice
de la biblioteca de todas las modalidades. El detalle de un proyecto se trae bajo demanda con la
herramienta `consultarProyecto`. No lee el contenido de los documentos: para eso están los hilos del
proyecto. Además hace cuentas, busca en internet y arma documentos, también con LaTeX propio
(`server/reglas-herramientas.ts`). Sus conversaciones se guardan con `proyecto_id` nulo.

## Pendiente

- **Python (`ejecutarCodigo`)**: solo está en los chats de un proyecto. Conviene traerlo junto con adjuntar archivos,
  porque este chat solo recibe texto y sin archivos que leer sirve de poco. Antes, ver unos días de uso.
- **Aviso de páginas sin abrir**: los chats de proyecto agregan «Cité sin abrir en este turno» con
  `avisoPaginasSinAbrir` (`src/features/agentes/domain/paginas-citadas.ts`). Aquí Hugo solo tiene la instrucción de abrir
  la página antes de citarla. `chat` no puede importar de `agentes`: habría que mover la función a `conversaciones`.

## Código

- Ruta: `src/app/api/chat/route.ts`
- Respuesta y persistencia: `src/features/chat/server/responder.ts`
- Contexto y herramientas de cartera: `src/features/chat/server/cartera.ts`
- Esquema: `src/db/schema/conversaciones.ts`
- Panel: `src/features/chat/components/chat-hugo.tsx`, dentro de `src/features/chat/components/chat-flotante.tsx`
- Consultas anteriores de un proyecto: `src/features/chat/components/consultas-anteriores.tsx`
