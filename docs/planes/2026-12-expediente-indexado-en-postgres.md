# Expediente indexado en Postgres: búsqueda sin cargar el texto y hojas de cálculo en celdas

Con el expediente de Risaralda (222 documentos, 57,9 millones de caracteres, unos 36 millones sin
duplicados) el chat y los agentes de fase ya consultan con herramientas en vez de recibir el texto.
Pero cada turno seguía cargando el texto de todos los documentos: `obtenerContexto` y
`obtenerContextoFase` usaban `expedienteConTexto`, y `buscadorDe` armaba el índice BM25 en memoria en
la primera búsqueda. Eso era transferencia desde Postgres, memoria de la función y CPU que crecen
con el expediente aunque la respuesta use dos documentos.

Además, `leerTablasExpediente` y `calcularTablasExpediente` reconstruyen las tablas de un Excel
a partir del texto aplanado con ` | ` (`tablasDe` en `src/features/expediente/domain/tablas.ts`), y
cada llamada vuelve a recorrer el documento completo. El archivo original tiene la estructura y
los valores numéricos, que hoy se pierden.

Este plan resuelve las dos cosas. El proyecto de referencia ya resolvió la primera
(`referencia:lib/chat/retrieve.ts`, `referencia:lib/chat/tools/leer-documento.ts`): fragmentos
guardados al indexar, búsqueda en la base y lectura paginada. De la segunda trae una parte
(`referencia:lib/documents/extract-xlsx.ts` trocea desde la grilla), pero tampoco guarda celdas
consultables.

## Objetivo

- Un turno del chat o de un agente de fase carga metadatos e inventario, no texto. Lee de Postgres
  solo los fragmentos y tramos que piden las herramientas.
- La calidad de la búsqueda no baja: `pnpm eval:recuperacion` y `pnpm eval:chat` iguales o mejores.
- Las tablas de Excel se consultan desde celdas guardadas, con el valor numérico de la celda.
- La evaluación (`evaluar-completitud`) no cambia en este plan: corre en Inngest por lotes y
  necesita el texto completo.

## Parte A: fragmentos y búsqueda en Postgres

### Esquema e indexado (hecho)

Lo vigente está en [la arquitectura del expediente](../arquitectura/expediente-en-el-contexto.md#índice-del-expediente-en-postgres).
Cambió respecto de la propuesta inicial:

- **El fragmento guarda su texto.** Leerlo con `substring` de `textos_documento.texto` obliga a
  Postgres a descomprimir el documento entero por cada candidato: los textos de Risaralda ocupan
  10 MB comprimidos para 59 millones de caracteres.
- **Columna `temas`** (grupos de conceptos, índice GIN) para el peso de un sinónimo. Los pares
  contiguos salen del `tsvector`, que conserva posiciones (`alto <-> chuscal`).
- **Sin función de Inngest nueva.** El texto se indexa justo después de guardarlo, en el mismo
  paso de `extraer-texto` y en la extracción en línea. Lo existente se rellena con
  `pnpm expediente:indexar` (`:prod` en producción).
- **De una pestaña de más de 300.000 caracteres se indexa solo el comienzo.** Con todo el texto,
  la base local con Risaralda ocupaba 133 MB en 60.192 fragmentos, el 88 % de 9 catálogos. Así
  quedan 30 MB en 13.458 fragmentos, y el relleno local tarda 5 segundos.

### Buscar (hecho)

Lo vigente está en [la arquitectura del expediente](../arquitectura/expediente-en-el-contexto.md#búsqueda-en-postgres).
Cambió respecto de la propuesta inicial:

- **Se puntúan todas las coincidencias, no 300 por `ts_rank_cd`.** La consulta devuelve de cada
  fragmento coincidente sus frecuencias, sus pares y si trae la frase, sin el texto, y BM25 corre en
  código sobre todas (hasta 5.000). Así el pasaje correcto no se pierde por el orden de
  `ts_rank_cd`, y el texto se lee solo de los 48 mejores.
- **Clave de contenido en cada fragmento** (`clave`, `VERSION_INDICE` 2). Sin ella el IDF contaba
  los ~600 fragmentos repetidos de Risaralda y 9 de 21 consultas cambiaban de orden.
- **Sin interruptor.** Si algún texto del turno no está indexado, se busca en memoria. El
  despliegue no espera al relleno.
- **La comparación es un script** (`pnpm eval:busqueda-expediente`) y no una variante de
  `eval:recuperacion`, que corre en vitest sin base de datos. Resultado: 21 de 21 consultas iguales.

### Leer y turno sin texto (hecho)

Lo vigente está en [la arquitectura del expediente](../arquitectura/expediente-en-el-contexto.md#turno-sin-texto).
Cambió respecto de la propuesta inicial:

- **La página del tramo la calcula Postgres** (`tramoDeTexto`), con la misma regla que `paginaEn`.
  `leerTramo` se partió en dos para que `lecturaDeParte` dé la misma lectura con solo el pedazo.
- **`desdeTexto` sigue cargando el texto de ese documento**: la búsqueda de la frase
  (`posicionDeTexto`) necesita el texto entero.
- **Las herramientas reciben un lector y no los textos** (`expedienteBuscable`), que lee de Postgres
  una vez por turno lo que piden. En el expediente chico el lector parte con los textos ya cargados.

Medición con Risaralda en la base local: preparar el turno pasó de 730 ms, 77 MB de memoria y
58 MB leídos de Postgres a 6 ms, 2 MB y 0,1 MB. El acierto de `eval:chat` en
[la guía](../operaciones/eval-chat.md). Falta medirlo con `eval:chat:prod` después del relleno.

## Parte B: hojas de cálculo en celdas

### Esquema

Dos tablas nuevas en un archivo de `src/db/schema/`:

- `tablas_hoja`: `version_id`, `hoja` (nombre), `orden`, `titulo` (las líneas que la presentan),
  `columnas` (text[]), `fila_desde`, `fila_hasta`, `recortada`.
- `filas_hoja`: `version_id`, `tabla` (orden de la tabla), `fila`, `celdas` (text[], el texto que
  muestra la hoja), `numeros` (double precision[], el valor de la celda si es número, null si no)
  y `terminos` (tsvector de la fila, índice GIN, para el filtro `filas`).

`numeros` sale del valor de SheetJS (`cell.t === "n"`, `cell.v`), no del texto formateado: se
acaba la lectura ambigua de `"3,255"` y de `"0.500"` para todo lo que viene de Excel. `numero()`
queda para PDF y Word.

### Extraer

- Un lector de la grilla en `src/lib/documentos/` que recorre cada hoja como hoy `filasDeHoja`,
  pero emite tablas: propaga las celdas combinadas, detecta la fila de encabezado (la primera
  con al menos tres celdas con texto seguida de filas de datos) y las subtablas con su
  título. Se porta la lógica de `referencia:lib/documents/extract-xlsx.ts` con sus pruebas, como
  dice el [plan del chat](2026-12-chat-expediente-siguientes-fases.md).
- El tope de filas por hoja para celdas sube de 5.000 (`MAX_FILAS_HOJA`) a 200.000 celdas por
  hoja, como el proyecto de referencia. El texto para el modelo mantiene su tope.
- `extraer-texto` guarda las celdas en el mismo paso. Si el libro no cabe en memoria, la hoja
  queda marcada `recortada` y el aviso sigue como hoy.
- Se sube `VERSION_EXTRACCION` para que los Excel existentes se vuelvan a leer.

### Consultar

- `leerTablasExpediente`: en un Excel elige las tablas cuyo `titulo` o `columnas` contienen las
  palabras del encabezado, y con `filas` filtra en SQL con `terminos`. Devuelve el encabezado y
  las filas elegidas, con el mismo formato y los mismos avisos que ahora.
- `calcularTablasExpediente`: en un Excel suma `numeros`, cuenta y agrupa en SQL o en
  `calcularTabla` sobre las filas filtradas. Las filas de total se siguen excluyendo.
- PDF y Word siguen por `tablasDe`. Las tablas de Word salen bien de `mammoth` y los PDF necesitan
  la heurística.
- Una herramienta nueva o un modo de `leerTablasExpediente` que lista las tablas de un documento
  con sus columnas, para que Hugo no adivine encabezados. Con eso `sinTablas` y sus encabezados se
  simplifican.

Punto de control: los casos de la matriz de 4 perfiles en `eval:chat` (Santa Rosa, La Virginia)
y los de cotizaciones del acuerdo marco dan lo mismo o mejor, con menos tokens.

## Orden

1. **Casos apartados.** Pendiente: falta elegir el expediente. Un segundo expediente grande con 8 a
   10 preguntas en otro fixture, que no se usen para ajustar. Sin esto no se sabe si los cambios
   generalizan. Los pasos siguientes avanzan sin él, pero sus mediciones solo valen para
   Risaralda hasta que exista.
2. **Parte A: esquema, indexado y relleno.** Hecho. Las herramientas todavía no cambian.
3. **Parte A: búsqueda desde Postgres**, comparada con el BM25 en memoria. Hecho.
4. **Parte A: lectura desde Postgres y turno sin texto** en el chat y en los agentes de fase. Hecho.
5. **Parte B: celdas al extraer y relleno.**
6. **Parte B: herramientas de tablas sobre celdas.**
7. **Documentación.** Lo vigente pasa a `docs/arquitectura/expediente-en-el-contexto.md` y este
   plan a `archivo/`.

Cada paso con `pnpm quality` y `pnpm test:db`, porque todos tocan `data/` o el esquema.

## Riesgos

- **Espacio en Postgres.** Medido en local con Risaralda: 30 MB. Producción tiene más proyectos,
  así que conviene revisar el tamaño de la tabla después del relleno.
- **Orden de la búsqueda.** Resuelto en el paso 3: se puntúan todas las coincidencias. El tope de
  5.000 solo actúa con un término presente en casi todo el expediente.
- **Memoria al extraer libros grandes.** SheetJS carga el libro entero. Con `concurrency: 3` en
  `extraer-texto` puede alcanzar. Si no, una función aparte con concurrencia 1 para libros de más
  de cierto tamaño.
- **Expedientes a medio indexar.** Resuelto: la primera búsqueda del turno indexa los textos que
  faltan (`completarIndice`) y `extraer-texto` reintenta el indexado en un paso aparte. Solo si
  eso falla se busca en memoria, y queda en el log. El relleno después de migrar evita que el
  primer turno de cada proyecto pague el indexado.
