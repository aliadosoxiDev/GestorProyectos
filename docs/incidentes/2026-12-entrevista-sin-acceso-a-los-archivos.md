# Al crear un proyecto, Hugo dijo que no tenía acceso a la carpeta de Drive que le compartieron

**Fecha:** 2026-12-22
**Entorno:** producción (Vercel, Inngest Cloud, DeepSeek V4.1 Flash en DeepInfra, Langfuse Cloud)
**Impacto:** en la entrevista de nuevo proyecto, Hugo no podía contestar nada que no estuviera ya en
la ficha. En otra conversación del mismo día ofreció dos veces leer un diagnóstico y luego dijo que
no podía.

## Síntoma

La persona eligió una carpeta de Drive con 170 documentos y pidió contar las sedes con el Excel de
seguimiento UNGRD. Hugo contestó "No tengo acceso a esa carpeta" y, al insistirle, "No puedo abrir
el drive".

## Diagnóstico

1. La conversación no está en la base de datos: antes de crear el proyecto vive en el navegador. Está
   en Langfuse, en las trazas de `entrevista-proyecto` (`51d66c6170…` y `022491b135…`). Las
   ejecuciones de `entrevistar-proyecto` en Inngest terminaron bien.
2. La lectura inicial abrió 30 archivos (`MAX_ARCHIVOS_LECTURA`), elegidos por su nombre. El Excel no
   estaba entre ellos.
3. El turno llevaba solo la ficha y los últimos 20 mensajes, sin la lista de archivos ni la carpeta, y
   la llamada al modelo no tenía herramientas.

## Causa

La entrevista se diseñó para completar la ficha con lo que ya se había leído. La pantalla muestra el
expediente junto al chat, y las instrucciones no decían qué contestar si le señalaban un archivo.

## Solución

1. El turno lleva los archivos subidos y la carpeta de Drive. `solicitarEntrevista` rechaza rutas de
   Storage que no sean del usuario.
2. `entrevistar` consulta primero (`consultar`) con las herramientas de
   `features/proyectos/server/herramientas-borrador.ts` y después escribe la respuesta. Van en dos
   llamadas porque con salida estructurada DeepSeek no pide herramientas
   ([incidente](2026-12-hugo-sin-herramientas-en-el-hilo-con-deepseek.md)).
3. Si la consulta falla, Hugo lo dice y sigue. No ofrece leer algo después.

Al repetir los turnos reales con DeepSeek aparecieron dos fallos que las pruebas con datos falsos no
mostraban:

- **Notas vacías.** En el último paso, con `toolChoice: "none"`, el modelo intentaba pedir otra
  herramienta y el texto llegaba vacío. Ahora ese paso lleva un mensaje que pide las notas
  (`PEDIDO_NOTAS`) y, si aun así llegan vacías, pasan los resultados de las herramientas.
- **Una hoja que no vio.** Pedir la tabla "sedes" coincidía solo con la hoja de resumen y Hugo
  concluyó que el libro no tenía la habitabilidad. `leerTablasExpediente` devuelve aquí también
  `encabezadosDelArchivo`.

Con los dos turnos del reporte, Hugo responde 137 sedes habitables de 306 en unos 8 segundos. Es el
mismo conteo que da la base de datos sobre el texto del Excel. Esa repetición usó los archivos de un
proyecto ya creado, no la carpeta de Drive de la persona, y por eso no mostró lo que sigue.

### Segundo fallo: la carpeta real no se alcanzaba a listar

Con lo anterior ya desplegado, Hugo contestó "La carpeta de Drive no se pudo abrir en este turno"
(traza `17f4f23e…`, 20:12 UTC). El acceso estaba bien. La carpeta tiene más de 400 subcarpetas y
`listarArchivosCarpeta` las pedía de una en una y sin reintentos: el listado falló a los 18 segundos.
No se conoce el error exacto de Drive, porque queda en los logs de Vercel y no se consultaron.

- El listado pide 8 carpetas a la vez: 476 archivos en 12 segundos, contra más de un minuto.
- Las llamadas a Drive se reintentan si falla la red o responde 429, 5xx o 403 por cuota. Ese 403 ya no
  cuenta como falta de acceso.
- Si Drive no responde, Hugo dice que basta con volver a preguntar, no que falte compartir la carpeta.
- **No juntar carpetas en una consulta con `or`.** Se probó con 40 por consulta y Drive devolvió 5 de
  los 476 archivos, sin error. Todo cambio al listado se compara con una carpeta real.

El turno real, con la carpeta de la persona, responde 137 de 306 en 23 segundos.

## Cómo detectarlo otra vez

- Respuestas de `entrevista-proyecto` con "no tengo acceso" o "no puedo abrir".
- En los logs, `no se pudo listar la carpeta de Drive`, `la consulta terminó sin notas` o `falló la consulta de archivos`.
- Turnos con archivos sin una traza `entrevista-proyecto-consulta` antes.
