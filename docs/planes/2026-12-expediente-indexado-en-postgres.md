# Expediente indexado en Postgres: búsqueda sin cargar el texto y hojas de cálculo en celdas

Con el expediente de Risaralda (222 documentos, 57,9 millones de caracteres, unos 36 millones sin
duplicados) el chat y los agentes de fase ya consultan con herramientas en vez de recibir el texto.
Pero cada turno sigue cargando el texto de todos los documentos: `obtenerContexto` y
`obtenerContextoFase` usan `expedienteConTexto`, y `buscadorDe` arma el índice BM25 en memoria en
la primera búsqueda. Eso es transferencia desde Postgres, memoria de la función y CPU que crecen
con el expediente aunque la respuesta use dos documentos.

Además, `leerTablasExpediente` y `calcularTablasExpediente` reconstruyen las tablas de un Excel
a partir del texto aplanado con ` | ` (`tablasDe` en `src/features/proyectos/domain/tablas.ts`), y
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

### Esquema

Tabla nueva `fragmentos_documento`, en su propio archivo de `src/db/schema/`:

| Columna | Tipo | Nota |
|---|---|---|
| `version_id` | uuid, FK a `versiones_documento`, `on delete cascade` | |
| `orden` | integer | PK compuesta con `version_id` |
| `desde`, `hasta` | integer | Posiciones en `textos_documento.texto`, las mismas que usa hoy `leerExpediente` |
| `pagina` | integer, null | De la marca `[Página N]` |
| `terminos` | tsvector | `to_tsvector('simple', …)` sobre los términos que ya calcula `terminos()` en `src/lib/ai/recuperacion.ts` (sin tildes, plurales simples y grupos de conceptos). Índice GIN |
| `largo` | integer | Términos del fragmento, para la normalización por largo de BM25 |

No se guarda el texto del fragmento: se lee con `substring` de `textos_documento.texto` por
`desde` y `hasta`. Eso evita duplicar decenas de megas por expediente grande.

En `textos_documento` se agregan `huella` (la de `huellaTexto`, para validar `leerExpediente` sin
cargar el texto) y `caracteres` (para `expedienteGrande` y el inventario).

Migración con `pnpm db:generate`. Si el índice GIN o el tipo `tsvector` no salen bien de
Drizzle, el índice va con `pnpm db:generate:custom`.

### Indexar

- `extraerYGuardar` (`src/features/proyectos/server/textos-expediente.ts`) guarda los fragmentos
  junto con el texto, en la misma transacción, usando `fragmentar` tal como está (ventanas de
  1.200 caracteres con 200 de solapamiento, sin cruzar páginas). Inserción por tandas.
- Las pestañas que pasan a celdas en la parte B no se indexan como texto si superan
  `MAX_LIBRO_COMPLETO`: un catálogo de 100.000 filas solo mete ruido en BM25 y se consulta por
  filas.
- Relleno de lo existente: una función de Inngest `indexar-fragmentos`, un paso por versión,
  lanzada por un script para las versiones vigentes con texto de la versión actual del extractor.
  Mientras una versión no tenga fragmentos, la búsqueda la nombra en `documentosSinTexto`, como
  hoy con el texto pendiente.

### Buscar

BM25 fiel al actual, en dos consultas:

1. **Candidatos.** `terminos @@ to_tsquery('simple', 't1 | t2 | …')` sobre los fragmentos de las
   versiones vigentes del proyecto (o de un documento). Los términos se limpian a `[a-z0-9]`.
   Ordenados por `ts_rank_cd`, hasta 300.
2. **Estadísticas del proyecto.** N fragmentos, largo medio y cuántos fragmentos contienen cada
   término de la consulta. Con el índice GIN son conteos baratos y una consulta con `unnest`.

Con eso, `server/` lee el texto de los candidatos por `substring` y les aplica el puntaje BM25 de
`recuperacion.ts` (términos, grupos con menor peso, pares contiguos y frase literal primero) con
el IDF del proyecto entero. El reordenamiento por embeddings sigue igual sobre los 24 primeros.

Operaciones de `data/` nuevas, un archivo cada una: `candidatos-fragmentos.ts`,
`estadisticas-fragmentos.ts`, `leer-tramo-documento.ts` (substring por versión y rango) y
`guardar-fragmentos.ts`.

Punto de control: `pnpm eval:recuperacion` mide `buscarEnBiblioteca`, no el expediente. Antes de
cambiar, se agrega al eval de recuperación una variante sobre un expediente indexado (las
preguntas de `test/fixtures/chat-expediente-risaralda.json` que se responden con una búsqueda)
y se comparan el BM25 en memoria y el de Postgres. Deben dar el mismo orden salvo empates.

### Leer

- `leerExpediente` valida la huella con la columna nueva y lee 12.000 caracteres por `substring`,
  con margen para que `leerTramo` corte en límite de línea y diga dónde sigue.
- `leerDocumentoExpediente` igual, por nombre. Si el documento no tiene texto, extrae como hoy.
- `leerTablasExpediente` y `calcularTablasExpediente` cargan el texto completo solo de los
  documentos elegidos por nombre (hasta 40, como ahora). Con la parte B, los Excel dejan de
  pasar por ahí.

### Turno sin texto

- `src/db/expediente.ts`: `expedienteConMetadatos`, con ficha, estado, versión del extractor,
  `huella` y `caracteres`, sin `texto`.
- `obtenerContexto` (chat) y `obtenerContextoFase` lo usan. `expedienteGrande` cuenta con
  `caracteres`.
- En un expediente chico (40 documentos o menos y bajo 150.000 tokens) el chat sigue mandando el
  texto completo: ese camino carga el texto, como ahora, porque lo va a enviar.

Punto de control: `pnpm eval:chat:prod` con el mismo acierto, y en el reporte la memoria y el
tiempo de preparar el turno antes y después.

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

1. **Casos apartados.** Un segundo expediente grande con 8 a 10 preguntas en otro fixture, que no
   se usen para ajustar. Sin esto no se sabe si los cambios generalizan.
2. **Parte A: esquema, indexado y relleno.** Las herramientas todavía no cambian.
3. **Parte A: búsqueda y lectura desde Postgres**, comparadas con el BM25 en memoria.
4. **Parte A: turno sin texto** en el chat y en los agentes de fase.
5. **Parte B: celdas al extraer y relleno.**
6. **Parte B: herramientas de tablas sobre celdas.**
7. **Documentación.** Lo vigente pasa a `docs/arquitectura/expediente-en-el-contexto.md` y este
   plan a `archivo/`.

Cada paso con `pnpm quality` y `pnpm test:db`, porque todos tocan `data/` o el esquema.

## Riesgos

- **Espacio en Postgres.** Sin texto por fragmento, el costo es el `tsvector` y el GIN. Hay que
  medir el tamaño con Risaralda antes de rellenar producción.
- **Orden de la búsqueda.** `ts_rank_cd` solo elige candidatos. Si el pasaje correcto queda fuera
  de los 300, se pierde. Se mide en el paso 3 con el eval de recuperación.
- **Memoria al extraer libros grandes.** SheetJS carga el libro entero. Con `concurrency: 3` en
  `extraer-texto` puede alcanzar. Si no, una función aparte con concurrencia 1 para libros de más
  de cierto tamaño.
- **Expedientes a medio indexar.** Entre el paso 2 y el fin del relleno, las versiones sin
  fragmentos se nombran como sin texto. El relleno debe terminar antes de activar el paso 3 en
  producción.
