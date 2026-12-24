# Con DeepSeek, Hugo no usa herramientas en el hilo de la idea: promete revisar y no lo hace

**Fecha:** 2026-12-11
**Entorno:** producción (Vercel, Inngest Cloud, DeepSeek V4.1 Flash en DeepInfra, Langfuse Cloud)
**Impacto:** con `IA_PROVEEDOR=deepinfra`, Hugo nunca pudo buscar en internet, consultar la
biblioteca, calcular, editar la ficha ni validar desde el hilo de la idea. Contestaba solo con lo
que ya tenía en el contexto, o con una promesa de revisión que no cumplía. En los 7 días previos
hubo 2 turnos de `conversar-idea` en producción, y los dos fallaron así. La ideación y la
investigación no se afectaron: esas sí buscaron.

## Síntoma

El equipo preguntó en el hilo de una idea "¿no era mejor hacerlo OXI-R por lo del terremoto?"
(proyecto de deserción escolar en Pereira, esfuerzo Alto).

- Al primer mensaje Hugo no contestó nada visible. Se guardó una respuesta con texto vacío.
- El equipo lo reenvió. Hugo contestó "Lo reviso con la norma en la mano antes de opinar." y el
  turno terminó ahí, sin búsquedas ni consultas en el trabajo del mensaje.

## Diagnóstico

1. Las trazas se leen con la API v2 de observaciones de Langfuse. La v3 (`/api/public/traces`)
   ya no existe en Langfuse Cloud desde el 2026-11-16: responde `LANGFUSE_V3_API_REMOVED`. No sirve
   `source .env.produccion` porque el archivo no se puede cargar como script de shell, así que se
   extraen solo las variables de Langfuse:

   ```bash
   grep -E '^LANGFUSE_(BASE_URL|PUBLIC_KEY|SECRET_KEY)=' .env.produccion > /tmp/lf.env
   set -a; source /tmp/lf.env; set +a
   curl -s -u "$LANGFUSE_PUBLIC_KEY:$LANGFUSE_SECRET_KEY" \
     "$LANGFUSE_BASE_URL/api/public/v2/observations?fields=core,basic,usage,io,metadata&type=GENERATION&fromStartTime=2026-12-12T03:20:00Z&limit=200"
   ```

   El agente de cada generación está en `metadata["attributes.langfuse.trace.name"]`
   (`investigar-territorio`, `idear-perfil`, `validar-idea`, `conversar-idea`). Las observaciones
   se agrupan por `traceId`.

2. Las dos generaciones de `conversar-idea` terminan con `finish_reason: stop` y la traza no tiene
   ninguna observación `TOOL`, aunque la petición declaraba `buscar_web`, `leer_pagina`,
   `leerReferencia`, `buscarEnReferencia`, `calcular`, `editarFicha` y `validarFicha`.

3. En la salida, el razonamiento del modelo planea las llamadas ("Voy a buscar: sismo Pereira
   Risaralda afectación UNGRD 2026… y leer el manual OXI-R"), pero en vez de pedirlas escribe el
   JSON final:

   ```json
   { "tipo": "respuesta", "texto": "", "ajuste": null, "opciones": null, "hallazgos": [] }
   ```

   En el segundo turno, el mismo JSON con `"texto": "Lo reviso con la norma en la mano antes de opinar."`.

4. En la misma sesión, `investigar-territorio` sí llamó herramientas (12 pasos con `tool-calls`).
   La diferencia es cómo combina herramientas y salida estructurada: la investigación lo hace en dos
   llamadas y la conversación en una.

5. Se reprodujo aislado contra DeepInfra con una herramienta simulada:

   | Variante | Llamadas a herramientas | Respuesta |
   |---|---|---|
   | `tools` y `Output.object` en la misma llamada | 0 | "Voy a buscar información sobre el sismo…" |
   | Primero `tools` sin `output`, después `toolChoice: "none"` con `Output.object` | 4 | Contesta con lo encontrado y su URL |

## Causa

El motor del hilo de la idea (`conversar.ts` de Ideación, ya retirado) llamaba a `streamText` con `tools` y con
`output: Output.object({ schema: respuestaHiloSchema })` a la vez. El proveedor de DeepInfra está
creado con `supportsStructuredOutputs: true` (`lib/ai/models.ts`), así que cada paso manda
`response_format` con el esquema JSON estricto. DeepInfra restringe la generación a ese esquema y
el modelo no puede emitir una llamada a herramienta, aunque la tenga declarada y la haya planeado.
El turno terminaba en el primer paso con el JSON.

Con Claude no se había visto: Anthropic acepta herramientas y salida estructurada en la misma
petición, y el hilo se construyó con Claude.

Contribuyó que una respuesta con `texto` vacío se guardaba igual, como un mensaje en blanco.

## Solución

Commit `f8aa296`, `fix(ideacion): que Hugo pueda usar herramientas en el hilo con DeepSeek`:

1. El turno va en dos llamadas, como `investigar.ts`. La primera tiene herramientas y no tiene
   `output`: Hugo trabaja y escribe su respuesta en texto libre. La segunda recibe esa
   conversación, tiene `toolChoice: "none"` y `Output.object`, y entrega la respuesta estructurada,
   que es la que se publica en vivo.
2. Las instrucciones le piden no anunciar revisiones ("lo reviso y te cuento"): revisar con las
   herramientas y contestar con lo encontrado.
3. Una respuesta con `texto` vacío falla el turno. `conversar-idea` lo reintenta una vez y, si
   vuelve a fallar, deja "No pude contestar este mensaje" en el hilo.

Después, la segunda llamada dejó de reescribir el texto: el de la primera se publica en vivo y la
segunda solo entrega el tipo, el ajuste, las opciones y los hallazgos, con el menor esfuerzo. Así
el turno no paga dos veces la respuesta ni espera a la segunda llamada para mostrarla.

La segunda llamada ya no existe: el tipo, el ajuste, las opciones y los hallazgos salen de herramientas
en la única llamada del turno. El comportamiento vigente está en [Ideación](../producto/ideacion.md#buscar-y-consultar-sin-volver-a-idear).

## Relacionado en la misma sesión

Antes de esta conversación, una ideación del mismo proyecto falló porque `idear-perfil` llegó dos
veces al tope de salida de 16.000 tokens (`finish_reason: length`). La siguiente corrida, ya con
el tope escalado por esfuerzo de `ff9da52`, terminó bien: una versión del perfil salió con 18.832
tokens. Es otra causa y ya estaba corregida.

## Cómo detectarlo otra vez

- Una traza de un agente con herramientas declaradas, sin observaciones `TOOL`, y cuyo
  razonamiento dice que va a buscar o consultar.
- Un mensaje de Hugo que promete revisar algo y no trae trabajo (búsquedas, consultas) en el hilo.
- Al agregar un agente con herramientas y salida estructurada: si debe correr con DeepSeek o con el
  worker local, separa el trabajo con herramientas de la respuesta estructurada. No van juntos en
  la misma llamada.
