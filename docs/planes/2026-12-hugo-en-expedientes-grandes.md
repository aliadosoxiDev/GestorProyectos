# Hugo en expedientes grandes: respaldo de lo que afirma, datos estructurados y memoria del expediente

El expediente de conectividad de Risaralda (proyecto `40e15b78-f634-4cfa-87ca-3df928d97ce3`) tiene
230 documentos, 223 únicos, 57,9 millones de caracteres y 11.687 fragmentos indexados. El 93 % del
texto son 37 hojas de cálculo, con libros de 11 millones de caracteres y sus copias. Hugo ya conversa
con inventario y herramientas sobre Postgres (ver
[el expediente en el contexto](../arquitectura/expediente-en-el-contexto.md)), pero la ideación, el
validador y las hojas de cálculo todavía tienen brechas frente a lo que exige un expediente así.

Este plan parte de dos revisiones de diciembre de 2026 y ordena lo que falta. Lo que ya está hecho
queda en la arquitectura y en [producto/ideacion.md](../producto/ideacion.md).

## Condiciones

- **Proveedor.** En producción todos los agentes corren con DeepSeek V4.1 Flash en DeepInfra y en
  local con el modelo que tenga cargado el worker (Splash). Claude solo hace OCR con Haiku. El caché
  de prompts y el `effort` de Anthropic no son palancas. Lo que pesa es cuánto texto entra en cada
  llamada: en el worker local leer el prompt tarda minutos (la ideación aprobada de Risaralda leyó
  1,48 millones de tokens en 18 minutos) y en DeepInfra se paga por token.
- **Medir antes de cambiar.** Cada paso de las fases 2 y 3 se compara con una corrida guardada del
  mismo proyecto: tokens, minutos, observaciones del validador y aciertos en `pnpm eval:chat`.

## Fase 1: respaldo de lo que Hugo afirma (hecha)

- **Copias fuera de los totales.** `leerTablasExpediente` y `calcularTablasExpediente` dejan una
  versión por texto (`sinTextoRepetido`). Antes, la serie "232.amp-conectividad" sumaba el libro y
  su copia "(2)".
- **Aviso por documento en todos los hilos.** `avisoSinConsulta` nombra cada documento citado que
  ninguna herramienta devolvió en el turno, y ahora corre también en el hilo de Ideación.
- **Cotejo de cifras en el validador.** Cada cifra que el perfil cita a un documento se busca en su
  texto extraído y el validador recibe el contexto o la ausencia. Con el perfil aprobado de
  Risaralda encontró que "10.627" y "2.300" no están en el documento al que se citan, y que "312" y
  "351" se atribuyen a encuestas de tres municipios cuando solo salen de una.
- **Lotes con el esfuerzo mínimo.** La lectura por lotes de la ideación pide el razonamiento más
  bajo del modelo. Antes no lo pasaba y razonaba con el nivel por defecto en cada lote.

## Fase 2: medir y estructurar

1. **Eval de Ideación.** Hecho: `pnpm eval:chat test/fixtures/ideacion-risaralda.json --fase ideacion`
   (ver [la guía](../operaciones/eval-chat.md)). Falta un segundo expediente apartado, como pide el
   [plan del expediente indexado](2026-12-expediente-indexado-en-postgres.md).

   Base del 20 de diciembre de 2026, con Qwen4 35B en Splash sobre la idea en revisión: 9 de 9
   correctas, 19 segundos y 1,9 pasos por pregunta, ninguna al tope. Cada llamada lleva unos 39.000
   tokens (perfil 11.700, índice de la biblioteca 8.000, herramientas 8.100, dictamen 2.900,
   inventario 2.300) y Splash lee del caché entre el 90 % y el 97 %. Dos respuestas citaron el
   documento técnico sin abrirlo y llevaron el aviso. Varias respuestas están en el perfil que Hugo
   ya tiene a la vista, así que el hilo no es el cuello de botella: lo es el ideador, que lee unos
   500.000 tokens por ronda y citó cifras a documentos que no las traen.
2. **Fichas de documento.** En producción `extraer-texto` encola `clasificarSoporte` al terminar, y
   el inventario ya usa la ficha (categoría, resumen y municipios) en vez de adivinar por el
   nombre. En local no se encola, para no ocupar el worker: Risaralda tiene 0 de 230 fichas y se
   llenan con la acción de clasificar pendientes del expediente. Falta comprobar cuántas tiene el
   proyecto en producción.
3. **Hojas de cálculo en celdas.** La parte B del
   [plan del expediente indexado](2026-12-expediente-indexado-en-postgres.md): tablas y filas en
   Postgres con el valor numérico de la celda, y las herramientas de tablas sobre SQL. Es la de más
   retorno en Risaralda por el peso de los libros.
4. **Búsqueda híbrida.** Vectores de todos los fragmentos calculados una vez por versión del texto
   (pgvector) y fusión por rangos con BM25, en vez de reordenar los 24 primeros de BM25. En la
   biblioteca subió el acierto entre los ocho primeros de 73 % a 82 %, con 22 preguntas. Necesita un
   servicio de embeddings en producción (DeepInfra sirve bge-m3) y confirmarlo con preguntas
   apartadas.

## Fase 3: ideador con herramientas y memoria del expediente

1. **Ideador que puede ampliar.** Hoy recibe una sola vez lo que preseleccionaron los lotes, con
   165 de 213 documentos recortados, y no puede abrir un documento ante una cifra ambigua. Pasa a
   recibir las fichas, el texto completo de los documentos clave (documento técnico, presupuesto,
   diagnóstico) y las herramientas del expediente, con un turno de trabajo y otro de salida
   estructurada, como el hilo: con `response_format` estricto DeepSeek no llama herramientas (ver
   [el incidente](../incidentes/2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md)). Debe bajar
   la entrada de unos 500.000 tokens por ronda a menos de 120.000.
2. **Validador con herramientas.** Con el cotejo como punto de partida, que pueda abrir el pasaje
   de una cifra que no apareció antes de dictaminar.
3. **Memoria de hechos del expediente.** Al indexar cada versión, un lector barato extrae hechos
   por entidad (municipio, sede, cotización, presupuesto, certificado) con su documento, página,
   hoja o celda. Dos documentos con cifras distintas conservan las dos y la discrepancia queda
   marcada. Se guarda por huella del texto y la reusan la ideación, los hilos y la evaluación, sin
   volver a leer el expediente en cada corrida.
4. **Consultas exhaustivas en Inngest.** Una pregunta que exige recorrer todo el expediente
   ("qué inconsistencias hay entre encuestas, documento técnico y presupuesto") se lanza como
   trabajo por lotes sobre la memoria de hechos, no como un turno del hilo.

## Riesgos

- **Falsos positivos del cotejo.** Un redondeo o una conversión (de pesos a millones) aparece como
  cifra no encontrada. El validador lo decide con la regla de sus instrucciones, y el eval de
  Ideación debe medir cuántas observaciones de evidencia son correctas.
- **Embeddings en producción.** Es otro servicio y otro costo por versión indexada. Sin él, la
  búsqueda sigue en BM25 como hoy.
- **Memoria desfasada.** Los hechos dependen de la huella del texto. Una versión nueva del
  documento los invalida, igual que hoy los fragmentos.
