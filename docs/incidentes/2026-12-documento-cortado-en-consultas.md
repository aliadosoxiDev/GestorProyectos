# En Consultas, Hugo anunció un documento en PDF y Word y no lo generó: la llamada se cortó en el tope de salida

**Fecha:** 2026-12-17
**Entorno:** producción (Vercel, DeepSeek V4.1 Flash en DeepInfra, esfuerzo Medio, Langfuse Cloud)
**Impacto:** el equipo pidió en Consultas el borrador de la certificación que firma el gobernador,
en PDF y en Word. Hugo leyó el expediente y la biblioteca, escribió "Ya tengo lo necesario.
Preparo el borrador en los dos formatos." y el turno terminó sin ningún archivo. En pantalla el
paso "Preparando el documento" quedó pendiente y no hubo aviso de error. El mismo tope aplicaba al
hilo de la idea y a los agentes de fase, que también generan documentos.

## Síntoma

En el panel de Hugo, modo Consultas, el equipo escribió "Si elaborame el borrador de la
certificación que va firmada por el gobernador, en pdf y en word". Hugo mostró unos 30 segundos de
trabajo (lecturas del Manual OXI-R, del modelo de certificado y cálculos sobre
`Seguimiento_UNGRD_Sedes.xlsx`), luego el paso "Preparando el documento" y la frase de arriba. No
apareció ninguna descarga.

## Diagnóstico

Las generaciones se leyeron con la API v2 de observaciones de Langfuse, como en
[Con DeepSeek, Hugo no usa herramientas en el hilo de la idea](2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md),
filtrando por `metadata["attributes.langfuse.trace.name"] == "chat-proyecto"` desde las 20:00Z.

La traza `0f4e9dbb` (20:44Z) tiene cuatro generaciones. Las tres primeras son las consultas que se
ven en pantalla y terminan con `finish_reason: tool_call`. La cuarta:

- `attributes.gen_ai.request.max_tokens: 8000` y `attributes.gen_ai.response.finish_reasons: ["length"]`,
  con exactamente 8000 tokens de salida.
- El razonamiento ocupa unos 11.000 caracteres. En él Hugo cuadró las cifras por municipio y
  redactó el certificado completo antes de escribirlo.
- Después vienen la frase visible (65 caracteres) y una llamada a `generarDocumento` con solo
  `formato: "pdf"` y `titulo`. Faltan `secciones`, que es donde iba el documento.

Una llamada cortada no pasa la validación de entrada y el AI SDK no la ejecuta. Como el paso
terminó por `length` y no por `tool-calls`, el bucle de pasos se detuvo ahí. La respuesta tenía
texto, así que se guardó tal cual, con la promesa y sin el archivo.

Los otros dos turnos de Consultas de esa tarde (`a528e676` y `9b2c3046`, respuestas sin documento)
terminaron con `stop` y usaron 3651 y 2511 tokens de salida. El tope de 8000 alcanza para responder,
pero no para razonar el documento y además escribirlo dentro de la llamada.

## Causa

1. El chat tenía `maxOutputTokens: 8_000` fijo, sin importar el esfuerzo. El hilo de la idea y los
   agentes de fase usaban 4000 en esfuerzo Bajo y 8000 en Medio. En los tres el razonamiento cuenta
   dentro del tope, y una llamada a `generarDocumento` lleva el documento entero como argumento.
2. Las instrucciones pedían una llamada por formato. Pedir PDF y Word obligaba a escribir el mismo
   documento dos veces en la salida.
3. Nada le pedía al modelo no redactar el documento en el razonamiento, así que lo escribía dos
   veces aunque pidiera un solo formato.
4. El chat no revisaba el `finishReason` del turno: una respuesta cortada se veía y se guardaba como
   una respuesta normal.

## Solución

1. `MAX_SALIDA_CON_DOCUMENTOS` en `src/features/conversaciones/server/generar-documento.ts` es el tope
   de las tres conversaciones que generan documentos: 16.000 tokens en Bajo, 24.000 en Medio,
   32.000 en Alto y 64.000 en Muy alto y Máximo, los mismos del ideador, que ya corre así con
   DeepSeek en producción. El tope no cuesta si no se usa.
2. `generarDocumento` recibe `formatos` (uno o los dos) en vez de `formato`: el contenido se escribe
   una vez y se compila en cada formato en paralelo. Si un formato falla, devuelve los que salieron
   y un `error` que nombra el que faltó. `enlaceDocumento` lee los dos resultados, el nuevo
   (`{ archivos }`) y el de los mensajes guardados antes (un archivo suelto).
3. `REGLAS_DOCUMENTOS` pide los dos formatos en una sola llamada y redactar el documento
   directamente en ella, sin escribirlo antes en el razonamiento.
4. En Consultas, si el turno termina por `length`, `avisarRespuestaCortada` agrega al stream "Mi
   respuesta superó el máximo de largo del modelo y quedó cortada. Si pediste un documento, no se
   generó. Pídemelo de nuevo con un esfuerzo menor o por partes.", y el mensaje se guarda con el
   mismo aviso. El hilo de la idea y los agentes de fase ya fallaban el turno con su propio mensaje
   de respuesta cortada.

## Cómo verificarlo

Pedir en Consultas, con DeepSeek y esfuerzo Medio, un documento largo en PDF y Word. En Langfuse la
generación que llama `generarDocumento` debe tener `max_tokens: 24000`, una sola llamada con
`formatos: ["pdf", "docx"]` y `finish_reason` distinto de `length`, y en pantalla deben aparecer las
dos descargas.
