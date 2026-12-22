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
mismo conteo que da la base de datos sobre el texto del Excel. La repetición usó los archivos de un
proyecto ya creado, no la carpeta de Drive de la persona.

## Cómo detectarlo otra vez

- Respuestas de `entrevista-proyecto` con "no tengo acceso" o "no puedo abrir".
- En los logs, `la consulta terminó sin notas` o `falló la consulta de archivos`.
- Turnos con archivos sin una traza `entrevista-proyecto-consulta` antes.
