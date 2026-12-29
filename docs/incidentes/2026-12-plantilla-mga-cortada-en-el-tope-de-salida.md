# La plantilla MGA no se llenó: "could not parse the response" porque la respuesta se cortó en el tope de salida

**Fecha:** 2026-12-20
**Entorno:** local (worker con Qwen4-35B-A3B, `IA_PROVEEDOR=local`, Langfuse local). El mismo tope
y la misma omisión del esfuerzo aplicaban en producción con DeepSeek V4.1 Flash en DeepInfra.
**Impacto:** en Formatos del expediente, la plantilla de requerimientos MGA falló en cada intento
con "No se pudo llenar. No object generated: could not parse the response.". Los otros formatos
se llenaron (4 de 5). Volver a llenar no servía: cada intento fallaba igual, tras unos tres minutos
y medio con el worker local.

## Síntoma

El panel de Formatos mostró "4 de 5 formatos quedaron listos en el expediente" y, en la tarjeta de
la plantilla MGA, el error del AI SDK tal cual. En `.next/dev/logs/next-development.log` hubo seis
`AI_NoObjectGeneratedError: No object generated: could not parse the response.` en 20 minutos,
cada uno precedido de "Inngest step error".

## Diagnóstico

Las generaciones se leyeron con la API v2 de observaciones de Langfuse
(`/api/public/v2/observations?type=GENERATION`). En las trazas `02650575` y `325adbe6` hay cinco
generaciones del llenador con exactamente 16.000 tokens de salida, el `maxOutputTokens` que tenía.

La salida de la generación `a3fba86e` tiene 53.753 caracteres de JSON válido hasta la última
celda: Hugo llenó en orden las once hojas de la plantilla y se cortó en la hoja Riesgos, a mitad
del valor de `F30`, con `finish_reason: "length"`. El contenido no tenía errores de forma: no cabía.

El error se veía como uno de parseo porque, con salida estructurada, el AI SDK lee el JSON dentro
de `generateText` y lanza `NoObjectGeneratedError` antes de devolver el resultado. La revisión de
`finishReason` que hacía el llenador después de la llamada nunca se ejecutaba. Es el mismo
comportamiento que documenta `src/lib/ai/respuesta-cortada.ts`.

## Causa

1. `llenarConIdea` (`src/features/formatos/server/agente-llenador.ts`) usaba `maxOutputTokens:
   16_000` para todos los formatos. La guía de la plantilla MGA pide llenar once hojas, incluidas
   las que después reemplaza el modelo MGA ("llénalas igual, por si el modelo no las trae"), y
   eso son cientos de celdas.
2. El llenador no capturaba `NoObjectGeneratedError` con `finishReason: "length"`, así que el
   error que llegaba al panel no decía que la respuesta se había cortado.
3. El llenador pedía el esfuerzo solo con `opcionesAnthropic({ effort: "medium" })`, que DeepInfra
   y el worker local ignoran. Sin `reasoning`, DeepSeek razonaba con su nivel por defecto, y su
   razonamiento cuenta dentro de `maxOutputTokens`, como en
   [En Consultas, Hugo anunció un documento en PDF y Word y no lo generó](2026-12-documento-cortado-en-consultas.md).
   No vale para toda llamada: en texto plano, sin `reasoning`, no razonó
   ([medición del 22 de diciembre](2026-12-memoria-del-proyecto-detenida.md#mediciones)).

## Solución

1. `MAX_SALIDA` en `agente-llenador.ts`: 32.000 tokens para los Excel y 16.000 para los Word. El
   ideador ya corre con topes de hasta 64.000 con DeepSeek en producción. El tope no cuesta si no
   se usa.
2. La llamada pasa por `esRespuestaCortada`, y un `finishReason: "length"` también se revisa en el
   resultado. En los dos casos el formato falla con "La respuesta de Hugo superó el máximo de …
   tokens y quedó incompleta.", que es lo que se ve en el panel.
3. El llenador pasa `reasoning: "medium"`, que llega a DeepInfra y al worker local como
   `reasoning_effort`. En Claude sigue mandando el `effort` de `providerOptions`, con el mismo valor.

Queda abierto recortar la salida de la plantilla MGA: cuando el proyecto ya tiene modelo MGA, la
guía podría pedirle a Hugo que se salte las hojas que el modelo reemplaza (Problemática,
Participantes, Población, Objetivos, Cadena de valor, Alternativa y Riesgos).

## Cómo verificarlo

En Formatos, Volver a llenar con un proyecto en ideación aprobada. En Langfuse, la generación
`agente-llenador-formato` de la plantilla MGA debe tener `max_tokens: 32000` y `finish_reason`
distinto de `length`, y con DeepSeek debe llevar `reasoning_effort: "none"` desde el 2026-12-29
([por qué](2026-12-ideas-casi-vacias-con-deepseek.md)). En el panel, la
plantilla debe quedar como borrador con su lista de pendientes.
