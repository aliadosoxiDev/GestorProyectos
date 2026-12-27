# El expediente en el contexto del modelo

Los agentes que trabajan por lotes (el evaluador, el ideador, el presupuestador y el formulador)
incluyen en el contexto inicial las partes del expediente que caben. Lo arma
`partesDeExpediente` en `src/lib/ai/partes-documento.ts`, a partir de lo que prepara
`entradasExpediente` en `src/features/expediente/server/textos-expediente.ts`.

## Hugo en los hilos: inventario y herramientas

Hugo en los hilos del proyecto no recibe el texto de cada documento, sea cual sea el tamaño del
expediente. Recibe el inventario por categoría (`src/features/expediente/domain/inventario.ts`) y
consulta con `buscarEnExpediente`, `leerExpediente`, `leerDocumentoExpediente`,
`leerTablasExpediente` y `calcularTablasExpediente`. Repartir un presupuesto de contexto entre
cientos de archivos dejaba unas pocas páginas de cada uno y cada turno mandaba cientos de miles
de tokens. No se extrae ni se carga texto al preparar el turno (ver
[el turno sin texto](#turno-sin-texto)): se busca en el texto ya guardado y
`leerDocumentoExpediente` extrae al abrir un documento que no lo tiene. Lo mismo vale para el
ideador antes de que haya una idea. `pnpm eval:chat` mide este modo con preguntas de respuesta
conocida (ver [la guía](../operaciones/eval-chat.md)).

Un archivo sin ficha muestra en el inventario cómo empieza su texto (los primeros 600 caracteres,
que trae `expedienteConMetadatos`, recortados a 160), y los que se llaman solo con un código, como
`D0833.pdf`, van en una línea con sus comienzos distintos y cuántos hay de cada uno. Las fichas no
se piden solas con el modelo local: en diciembre de 2026 Hugo tomó 128 evaluaciones de daños por
fichas de dotación porque solo veía el código, y no las abrió.

### Respuestas sin consultar el expediente

Con el inventario a la vista, Hugo puede contestar sin abrir nada. En diciembre de 2026 dio los
totales de la matriz de 4 perfiles en un solo paso, sin herramientas, con pestaña y filas, y la
matrícula era otra. Por eso **una respuesta que cita un documento del expediente sin haberlo
consultado en el turno lleva un aviso** (`avisoSinConsulta` en
`src/features/expediente/domain/citas-expediente.ts`, aplicado en `responderEnFase`,
el motor de todos los hilos). Consultar un documento no respalda la cita de otro: cuenta como
consultado el documento que nombra la salida de una herramienta del expediente (`titulo`,
`documento`, `sinTablas`, `sinFilas`), no los `pendientes` ni los que no tienen texto. El aviso
nombra los que citó sin abrir, para no poner en duda lo que sí salió de una herramienta, como una
cotización. Consultar solo la biblioteca no cuenta. El catálogo que devolvió
`consultar_acuerdo_marco` sí, aunque el equipo tenga una copia en el expediente. En Ideación no avisa de los documentos que ya son fuentes del perfil
con que empezó el turno: esas cifras las coteja el validador (ver
[producto/ideacion.md](../producto/ideacion.md)). `documentosCitados` reconoce el nombre entre
corchetes, sin extensión, tildes ni mayúsculas, o el nombre completo con su extensión. El nombre
exacto manda: citar `Oferta.xlsx` no acusa a `Oferta (2).xlsx`.

En Estructuración y Formulación tampoco avisa de lo que Hugo leyó de segunda mano, si se puede
cotejar (`respaldadoDeSegundaMano`):

- Una cifra vale si aparece en un texto que nombra ese documento: una línea de la evaluación, el
  presupuesto, el documento técnico o el modelo MGA del contexto (`respaldo` de `contextoProyecto`), o
  un requisito que devolvió `leerRequisitos` en el turno. Si la cifra está junto a otro documento, avisa.
- Sin cifras, vale lo que nombró `leerRequisitos` en el turno. Con solo el contexto, vale contar algo
  del archivo sin atribuirle contenido, como que entró después de la evaluación.
- La memoria del proyecto no respalda: lo que Hugo recuerda de otro chat no se cotejó con el archivo.

Esto comprueba que la cifra venía del gestor con ese documento, no que el documento la diga.

### Cifras que solo están en la memoria

Hugo recuerda cifras de otros chats y a veces las menciona sin decir de dónde salen ni citar un
archivo, y entonces el aviso de citas no aparece. `avisoCifrasDeMemoria` compara la respuesta con la
memoria del proyecto: una cifra de cinco dígitos o más que está ahí, y no en el contexto, en el chat
ni en lo que devolvió una herramienta del turno, lleva su propio aviso. Es poco frecuente: lo que
el equipo aprobó suele estar también en la ficha o en el modelo MGA, y entonces no avisa. Cuando la
cifra es la respuesta, Hugo abre el archivo (10 de 10 en la medición de diciembre de 2026).

La calculadora no cuenta como fuente: devuelve las cifras que recibe. Tampoco cuenta un mensaje
anterior de Hugo que dio la cifra con este aviso (`sinCifrasAvisadas`): si la repite, vuelve a avisar
hasta que la lea o el equipo la escriba.

No detecta cifras abreviadas ("5.723,7 millones") ni las que Hugo calcula con una recordada.
`pnpm eval:chat` cuenta las corridas que llevan cada aviso (`separarAvisoSinConsulta`).

### Páginas web citadas sin abrir

Con DeepSeek y el worker local, el buscador solo le da a Hugo un extracto de cada página.
`avisoPaginasSinAbrir` (`src/features/agentes/domain/paginas-citadas.ts`) avisa si la respuesta cita una
URL que Hugo no abrió con `leer_pagina` en el turno, o que ninguna herramienta le dio. No avisa de las
que estaban en el contexto, en lo que escribió el equipo, en un mensaje anterior de Hugo sin este
aviso, ni de las que devolvió otra consulta, como Datos Abiertos. Con Claude cuentan como abiertas
las páginas de su búsqueda. No detecta una fuente nombrada sin su URL, ni comprueba que la página
diga lo que Hugo le atribuye.

## Consulta por tramos

`src/features/expediente/server/herramientas-expediente.ts` ofrece `buscarEnExpediente` y
`leerExpediente` sobre el texto guardado, y `leerDocumentoExpediente` para abrir un documento por
su nombre. Los hilos leen con `leerDocumentoExpediente` desde la posición del resultado (ver
`docs/producto/agentes-de-fase.md`). Quedan fuera los archivos sin
texto y las copias de la biblioteca, que tienen sus propias herramientas. Cuando la búsqueda
trabaja sobre el texto guardado, los documentos sin texto vigente se nombran en
`documentosSinTexto`. Para buscar en un solo documento, `buscarEnExpediente` acepta el id de un
resultado o el nombre como lo acepta `leerDocumentoExpediente` (sin tildes, sin extensión o una
parte), y si la parte coincide con varios devuelve los candidatos. Si todos los textos del turno
están indexados, o la primera búsqueda del turno logra indexar los que faltan, la búsqueda corre en
Postgres (ver [el índice](#índice-del-expediente-en-postgres)). Si no, el índice BM25 se arma en
memoria en la primera búsqueda del turno y se reutiliza (`buscadorDe`). Para ampliar un fragmento se comprueban el identificador del documento y la
huella del texto.

## Tablas de formularios repetidos

`leerTablasExpediente`, en `src/features/expediente/server/herramientas-expediente.ts`, devuelve
todas las tablas que coinciden con un encabezado en los documentos cuyo nombre contiene una parte
dada: uno solo o una serie entera, como las encuestas por municipio. La extrae `tablasCon` en
`src/features/expediente/domain/tablas.ts`. Una tabla coincide si todas las palabras de la consulta
están en ella o en las tres líneas que la presentan, que es donde un formulario pone la pregunta.
Se quitan las filas vacías y se corta por filas una tabla de más de 8.000 caracteres, diciendo
cuántas faltan. Con `filas` quedan el encabezado y las filas que contienen esas palabras: de la
matriz de 4 perfiles, una hoja de 39.000 caracteres, las 9 sedes de La Virginia. Sin ese filtro
Hugo tardó casi cuatro minutos leyendo la hoja por tramos. Cada llamada devuelve
hasta 60.000 caracteres, y lee de Postgres hasta 40 documentos y 2 millones de caracteres de texto
(`MAX_CARACTERES_LEIDOS_TABLAS`): el primer documento entra aunque pase ese tope, para que un libro
grande pedido por su nombre se pueda consultar. Sin el tope, una parte del nombre como "xlsx" cargaba
todos los libros, catálogos de 11 millones de caracteres incluidos. Lo que no cabe se nombra en
`pendientes`, y los documentos
sin la tabla en `sinTablas`, con cuántas tablas tienen y la primera fila de hasta cinco. En una hoja
de cálculo las columnas suelen ser siglas (`VEL_4P`): sin los encabezados, Hugo pidió "perfil" en
la matriz de 4 perfiles y concluyó que el extractor no había tomado sus cuadros.

Si una tabla coincide con el encabezado pero ninguna fila contiene lo pedido en `filas`, el
documento va en `sinFilas` y no en `sinTablas`. Cuando esas palabras están en el nombre del
documento, `avisoFilas` dice que se pida ese documento sin filas: en la serie de encuestas el
municipio va en el nombre del archivo y no en las filas. Con `filas: "QUINCHIA"`, Hugo leyó la
encuesta entera por tramos (12 pasos y 386.000 tokens).

Existe porque la búsqueda devuelve ocho fragmentos y una lectura 30.000 caracteres. En diciembre
de 2026, con 12 encuestas diagnósticas, Hugo respondió bien los municipios cortos pero contó menos
de la mitad de las sedes de Quinchía (112.000 caracteres) y dijo que Guática tenía tablas en
blanco. Las tablas de velocidad de las 12 encuestas ocupan 21.000 caracteres con esta herramienta.

## Totales y conteos sobre tablas

`calcularTablasExpediente` cuenta, suma y agrupa en código las filas de las mismas tablas que
encuentra `leerTablasExpediente`, en un documento o una serie. Lo hace `calcularTabla` en
`src/features/expediente/domain/calculo-tablas.ts`. Las filas se eligen con `filas` (palabras en
cualquier celda) o con `donde` (palabras completas en una columna: `{columna: "Nula", contiene:
"X"}` cuenta las marcas de un formulario y `20` no coincide con `200`). Suma columnas, agrupa por
una y lista los valores de una columna de las filas contadas (hasta 60). Las columnas se nombran
como en el encabezado, sin tildes ni mayúsculas o por una parte si es única. Si no existe, la
respuesta trae las columnas de la tabla. Una celda vacía suma 0 y las que no son número se
reportan en `noNumericas`. Los números aceptan miles con punto o coma, y un punto seguido de tres
cifras se lee como miles, salvo después de un cero (`0.500` es medio). Con varias tablas, `total` suma las filas, las columnas que todas tienen
y los grupos.

Las filas cuya primera celda con texto empieza por "total", "subtotal" o "gran total" no se
cuentan ni suman y se nombran en `filasDeTotal`. Un cuadro repetido igual en el mismo documento
se calcula una vez. Un documento con el mismo texto que otro de la serie (misma huella, como un
libro y su copia "(2)") no se lee ni se suma en `leerTablasExpediente` ni en
`calcularTablasExpediente`: va en `copias` con el documento al que es igual (`sinTextoRepetido`). `total` trae `avisosTotal` si alguna tabla no entró por faltarle una columna,
si las tablas sumadas tienen columnas distintas (una hoja de resumen y una de detalle se sumarían
juntas) o si una hoja se recortó al extraer el texto (más de 5.000 filas), y en ese caso la tabla
trae `parcial`. Con `filas`, los documentos sin ninguna fila que las contenga van en `sinFilas`
con el mismo `avisoFilas` de `leerTablasExpediente`: antes cada tabla daba 0 filas y el total 0.

Al leer tablas, `tablasDe` une una tabla que sigue en la página siguiente con las mismas columnas
y solo marcas de página en medio, y omite el encabezado repetido: si no, la primera fila de datos
de la página pasaba por encabezado. En Excel y PDF, una vez empezada la tabla también sigue una
fila de dos celdas, porque el extractor quita las celdas vacías del final. Esas filas se separan
por ` | ` sin recortar antes, así que una que empieza con una celda vacía no corre las columnas.

Existe porque Hugo sumaba leyendo las filas: con las 45 sedes de Santa Rosa de Cabal en la matriz
de 4 perfiles dio 599 equipos y son 602. Las instrucciones le piden usarla para todo total o
conteo en vez de sumar él.

## Cruce de dos cuadros

`cruzarTablasExpediente` dice qué filas de un cuadro están en otro (las sedes de una donación contra
las de un seguimiento). Lo hace `cruzarTablas` en `src/features/expediente/domain/cruce-tablas.ts`, por
las columnas que identifican la fila, de lo general a lo particular. Compara sin tildes, mayúsculas ni
palabras como IE, SE o Sede, acepta que un nombre contenga al otro y reconoce los escritos sin espacios.
Devuelve:

- `cruzan`: filas con una sola pareja, agrupadas por la primera columna de `mostrarDeB`.
- `ambiguas`: filas que coinciden con varias, con sus candidatas, y las que comparten su pareja con otra
  de nombre distinto. Dos filas de nombre parecido no son un duplicado, salvo que tengan el mismo código.
- `sinCoincidencia`: filas de A que no aparecen en B, con las de la misma institución en `parecidas`.
- `sinCoincidenciaEnA`: filas de B que no aparecen en A. Va siempre, porque Hugo pone cualquiera de
  los dos cuadros primero.

Un libro puede tener otra hoja con columnas parecidas. Si alguna tabla del documento tiene las columnas
pedidas con su nombre exacto, `tablasDelCuadro` deja fuera las que solo se parecen y las nombra en
`tablasExcluidas`. Si ninguna lo tiene exacto, entran las parecidas. Existe porque en el seguimiento de la UNGRD la
hoja del inventario de archivos tiene «Sedes vinculadas», y sus 149 filas se cruzaron como sedes.

Si falta una columna, el error trae los encabezados y pide repetir la llamada. El cruce es por nombre:
si los dos cuadros traen un código común (el DANE de la sede), Hugo tiene la instrucción de cruzar por
esa columna. Existe porque Hugo comparaba a ojo
([incidente](../incidentes/2026-12-mensaje-cortado-y-cruce-a-ojo-en-ideacion.md)).

`src/lib/ai/recuperacion.ts` separa páginas y genera ventanas de 1.200 caracteres con
200 de solapamiento. Ordena candidatos con BM25 sobre términos, grupos de conceptos con
menor peso y pares de palabras contiguas de la consulta. La frase literal completa va primero.
`pnpm eval:recuperacion` mide la calidad con preguntas sobre la biblioteca de referencia
(`test/fixtures/consultas-recuperacion.ts`) y la prueba falla si baja de los mínimos.
Mide `buscarEnBiblioteca`, el mismo camino de `buscarEnReferencia`. Hasta diciembre de 2026
la herramienta probaba primero una búsqueda literal y BM25 solo si esa no encontraba nada. La
literal respondía 19 de 22 preguntas y acertaba entre los ocho primeros en 50 %, frente a 73 %
de BM25. Darle puntos extra a la coincidencia literal dentro de BM25 tampoco mejoraba, así que
se quitó.
Si se configura un servicio de embeddings, se le envían la consulta y hasta 24 fragmentos
para reordenarlos. Si falla se usa el resultado local. El chat de cartera no recibe las
herramientas del expediente.

Con `EMBEDDINGS_URL` y `EMBEDDINGS_MODELO`, `pnpm eval:recuperacion` mide también el camino
híbrido y guarda los vectores en `node_modules/.cache/embeddings-eval`. En diciembre de 2026 se
midió con bge-m3 local (llama.cpp en Docker) sobre las 22 preguntas:

| Variante | En 1 | En 3 | En 8 | MRR |
| --- | --- | --- | --- | --- |
| BM25 | 32 % | 45 % | 73 % | 0,43 |
| Reordenar 24 candidatos (actual) | 27 % | 64 % | 73 % | 0,45 |
| Reordenar 50 candidatos | 27 % | 64 % | 77 % | 0,46 |
| Solo vectores, todo el corpus | 23 % | 55 % | 73 % | 0,43 |
| Fusión por rangos (RRF, k=20) de BM25 y vectores | 36 % | 59 % | 82 % | 0,51 |

Reordenar los 24 primeros tiene techo: solo 17 de las 22 preguntas tienen su pasaje entre esos
candidatos. Las que faltan quedan en las posiciones 25 a 28 de BM25 o más allá de la 200, donde
solo las alcanza una búsqueda por vectores en todo el corpus. La fusión necesita los vectores
de todos los fragmentos (2.250 en la biblioteca), así que conviene calcularlos una vez por versión
del texto. Con 22 preguntas, y la variante elegida entre cuatro sobre esas mismas preguntas, la
diferencia es de una o dos preguntas. Hay que confirmarla con preguntas apartadas antes de
cambiar la herramienta.

## Índice del expediente en Postgres

`fragmentos_documento` guarda los fragmentos del texto de cada versión, para buscar sin cargar el
texto en la función. Los arma `fragmentosParaIndice` en `src/lib/ai/recuperacion.ts` con las mismas
ventanas y términos que el índice en memoria (`fragmentar` y `terminos`): cada fila lleva su
texto, su clave de contenido (`claveFragmento`), su posición (`desde`) y página, sus términos en un `tsvector` (`simple`, con posiciones,
índice GIN), sus grupos de conceptos (`temas`, índice GIN) y su largo en términos. De una pestaña
de hoja de cálculo de más de 300.000 caracteres (`MAX_HOJA_INDEXADA`) solo se indexa el comienzo,
con su nombre y su encabezado: son catálogos que se consultan por filas con las herramientas de
tablas.

`textos_documento` guarda además la `huella` del texto (la misma de `huellaTexto`) y sus
`caracteres`, que calcula Postgres al guardar, e `indice`, la `VERSION_INDICE` con que se
fragmentó o null. `guardarTextoDocumento` borra los fragmentos y deja `indice` en null si el texto
cambia. `indexarTexto` (`src/features/expediente/server/indexar-texto.ts`) fragmenta justo después
de guardar el texto, en la extracción de Inngest y en la extracción en línea, y
`guardarFragmentos` solo escribe si la huella del texto guardado sigue siendo la del texto
fragmentado. Si indexar falla, el texto queda guardado sin fragmentos: en Inngest, `extraer-texto`
lo reintenta en un paso aparte (`indexar`) sin volver a extraer, y si aun así falta, lo indexa la
primera búsqueda del turno.

Los textos guardados antes del índice, o con otra `VERSION_INDICE`, se indexan con
`pnpm expediente:indexar` (`pnpm expediente:indexar:prod` en producción, `--proyecto <id>` para
uno solo). Se puede cortar y volver a correr.

### Búsqueda en Postgres

`buscarEnExpediente` busca con `buscarFragmentos` (`src/features/expediente/server/buscar-fragmentos.ts`)
cuando `expedienteBuscable` trae `indexadas`: todos los textos buscables del turno están indexados
con la `VERSION_INDICE` vigente. Si falta alguno (el relleno no terminó o indexar falló),
`completarIndice` los indexa en la primera búsqueda del turno, una sola vez, y la búsqueda sigue en
Postgres. Indexar lo que falta nunca lee más texto que buscar en memoria, que cargaría el expediente
entero, y queda hecho para los turnos siguientes. Deja en el log `expediente: indexadas en el turno`
con cuántas versiones y cuánto tardó. Si indexar falla o un texto cambia mientras tanto, el turno
busca en memoria y lo registra con `expediente: no se pudo completar el índice`. Con textos
precargados la búsqueda sigue en memoria, que no lee nada más.

Puntúa con el mismo BM25 que la búsqueda en memoria (`puntuar` en `recuperacion.ts`), en tres
consultas:

1. **Coincidencias** (`candidatosFragmentos`): los fragmentos con algún término de la consulta en
   `terminos` o alguno de sus grupos en `temas`, sin el texto. De cada uno trae cuántas veces
   aparece cada término y cada término de sus grupos (de las posiciones del `tsvector`), qué pares
   contiguos tiene (`a <-> b`) y si contiene la frase literal. Hasta 5.000, por `ts_rank_cd`.
2. **Estadísticas** (`estadisticasFragmentos`): cuántos fragmentos hay, su largo medio y en cuántos
   aparece cada término, grupo y par. Los fragmentos con la misma `clave` cuentan una vez, como en
   memoria, que descarta los repetidos.
3. **Texto de los mejores** (`textosFragmentos`): los 48 de mayor puntaje, para quitar los
   repetidos y pasar 24 al reordenamiento por embeddings, igual que en memoria.

`pnpm eval:busqueda-expediente casos.json` compara las dos búsquedas sobre un proyecto, sin
embeddings. Con las 21 consultas de Risaralda (las preguntas de `eval:chat` y diez consultas cortas)
Postgres da los mismos 8 resultados en el mismo orden que la memoria sobre lo mismo que se indexa, y
entre 30 y 500 ms por búsqueda. Frente a la búsqueda en memoria anterior, en 10 consultas cambian
1 o 2 de los 8 resultados y en una cambian 4, por las filas de los catálogos que ya no se indexan.

Una consulta sin términos (solo palabras de menos de tres letras o vacías) no devuelve nada. En
memoria podía devolver los fragmentos con la frase literal.

El buscador de la página del Expediente usa el mismo índice con `buscarEnTextos`
(`src/features/expediente/server/buscar-en-textos.ts`), pero lista documentos y no fragmentos:
`buscarDocumentosIndice` exige todas las palabras en un fragmento, literales o por su grupo, y
ordena con `ts_rank_cd`. Le suma la frase literal sobre el texto completo (`buscarContenido`), que
cubre las palabras a medio escribir, los textos sin indexar y el interior de las hojas enormes.

## Turno sin texto

Los hilos del proyecto (`obtenerContextoFase`) y el ideador cargan el
expediente con `expedienteConMetadatos` (`src/db/expediente.ts`): estado, versión del extractor,
ficha, huella, `caracteres` e índice de cada texto, sin el texto. Con Risaralda, preparar el turno pasó de 730 ms, 77 MB de memoria y 58 MB leídos de
Postgres a 6 ms, 2 MB y 0,1 MB (base local).

`expedienteBuscable` (`src/features/expediente/server/leer-documento-expediente.ts`) arma lo que
consultan las herramientas: las versiones buscables, los documentos sin texto, las versiones
indexadas y dos lectores. Cada herramienta lee solo lo que pide:

- `buscarEnExpediente`: Postgres (`buscarFragmentos`). Si falta un índice, lo completa
  (`completarIndice`). Solo si eso falla carga los textos buscables una vez en el turno y busca en
  memoria.
- `leerExpediente` y `leerDocumentoExpediente` con `desde`: el tramo con `tramoDeTexto`, que trae
  de Postgres el pedazo, el carácter anterior, el largo y la página de inicio. `lecturaDeParte`
  (`consulta-referencia.ts`) arma con eso la misma lectura que `leerTramo` con el texto entero.
- `leerDocumentoExpediente` con `desdeTexto`: el texto de ese documento, para encontrar la frase.
- `leerTablasExpediente` y `calcularTablasExpediente`: el texto de los documentos elegidos por
  nombre (hasta 40), una vez por turno.

Si quien arma las herramientas ya cargó el texto (`conTextoGuardado`), las herramientas
reutilizan ese texto en vez de volver a leerlo.

Una sola herramienta todavía puede leer mucho: `leerTablasExpediente` sobre un libro con
catálogos carga sus 11 millones de caracteres. La [parte B del plan](../planes/2026-12-expediente-indexado-en-postgres.md)
lo cambia por celdas guardadas.

## Presupuesto

`presupuestoExpediente` en `src/lib/ai/models.ts` dice cuánto cabe:

| Proveedor | Tokens para el expediente | PDF |
|---|---|---|
| DeepSeek V4.1 Flash en DeepInfra | 500.000 | Texto extraído, con OCR de Claude para escaneos |
| Claude | 500.000 | Como archivo hasta 500 páginas y 22 MB, el resto como texto |
| Worker local | 60 % del contexto que informa el worker en `/status` (131.072 si no responde) | Siempre como texto |

En el evaluador, la biblioteca de referencia ocupa hasta el 40 % de ese presupuesto y el
expediente usa lo que sobra. `seleccionarReferencia` mete las piezas de la más pequeña a la más
grande y deja por fuera las que no caben. Con un worker de poco contexto suelen quedar por fuera
las grandes, como la sección del Anexo 1 de la línea o los manuales. El evaluador las guarda en
`evaluaciones.referencia_omitida` y el panel avisa que se evaluó sin ellas.

El contexto es un tope, no una meta: si el expediente y la referencia que aplica pesan 100.000
tokens, eso es lo que se manda aunque el modelo admita 600.000.

## Lectura por lotes en Estructuración

Con DeepInfra, la función de Inngest `evaluar-completitud` prepara las versiones vigentes
y calcula cuánto cabe después de la normativa. Si todo el texto cabe se conservan las tres
corridas habituales. Si hay textos que se recortarían por espacio o formato, se envía su
contenido extraído completo en lotes de hasta 180.000 caracteres y 24 segmentos. Los
soportes que caben completos pasan directamente al dictamen. Las copias de biblioteca
y los archivos sin texto quedan fuera de la lectura previa. En el expediente de Risaralda
(222 documentos, 57,9 millones de caracteres) la lectura previa habría sido de 331 lotes.

## Libros de hoja de cálculo grandes en la evaluación

Un libro de más de 300.000 caracteres (`MAX_LIBRO_COMPLETO`) llega compactado a la lectura
por lotes y al dictamen. Lo hace `compactarLibro` en
`src/features/evaluaciones/domain/libro-compacto.ts`. Casi siempre es una cotización del Acuerdo
Marco de Precios o un modelo de precios. El simulador del acuerdo marco pone la cotización
del proyecto en unas pestañas pequeñas (`Cotizacion`, `ResumenCotizacion`, `SolCotizacion`)
y el catálogo completo en otras de 100.000 filas. En Risaralda, `232.amp-conectividad4g` tenía
41.000 caracteres de cotización y 10,8 millones de catálogo. El dictamen recibía unos 3.000
caracteres del inicio, que eran listas de validación.

Las pestañas se resumen de la mayor a la menor hasta que el libro cabe. Cada resumida queda
con su nombre, tamaño, número de filas y encabezado, al final del texto. De las enteras van
primero las de cotización, resumen, totales o presupuesto (por el nombre) y luego las demás
de la menor a la mayor, porque el inicio es lo que siempre ve el dictamen. El texto guardado
no cambia: Hugo sigue consultando el catálogo con `leerTablasExpediente`. Con eso los
libros de Risaralda bajan de 11 millones a entre 150.000 y 270.000 caracteres y entran en
la lectura por lotes. La cobertura marca como recortado un libro compactado aunque su
texto quepa. La compactación es una función del texto guardado, así que la lectura por
lotes y el dictamen la aplican igual y sus posiciones y huellas coinciden.

Las cotizaciones y precios son soportes prioritarios, como el documento técnico y el
presupuesto (`soportePrioritario`). Un nombre con `amp` cuenta como cotización.

Límite: qué pestaña se resume depende solo del tamaño. En un catálogo con una pestaña por
departamento, la del departamento del proyecto puede quedar resumida.

Cada lote es un paso durable y se leen hasta cinco a la vez. DeepSeek devuelve por
segmento hasta ocho pares de bloque y requisito, o una lista vacía. Cada bloque contiene
hasta 1.000 caracteres. Se descartan los códigos que no existen, las posiciones fuera del
segmento y los segmentos desconocidos o repetidos. Un segmento sin respuesta queda sin
evidencias. Ninguno de esos casos detiene la evaluación: con muestreo determinista, un
reintento devolvería lo mismo. Los descartes quedan en el registro del servidor. Los pasos
devuelven identificadores y posiciones, nunca el texto del soporte. Se comprueban
versiones, huellas del texto e insumos antes de cada dictamen. Si cambiaron, la evaluación
falla sin reintentos (`ExpedienteCambiadoError`) y pide volver a evaluar. Una nueva
ficha de clasificación no cambia los límites ya fijados.

`src/features/evaluaciones/server/lotes.ts` reúne el inicio y pasajes literales del original
dentro del espacio asignado a cada versión. Si no hay pasajes señalados y caben al menos
3.000 caracteres, intenta recuperar evidencia con BM25. El reparto por lotes permite
selecciones menores a los umbrales de la lectura directa. Si no quedan siquiera 300
caracteres por texto que se debe reducir, la evaluación se detiene. Las tres corridas
reciben la misma selección. La lectura previa no vota y su consumo se suma una sola vez.
Enviar el texto completo por partes no garantiza que todas las evidencias lleguen al dictamen.

## Cómo se ajusta la lectura directa

1. **Documentos de la biblioteca.** Al extraer el texto se guarda el SHA-256 del archivo en
   `textos_documento.sha256`. Si coincide con una fuente del índice de la biblioteca
   (`documentoDeReferencia` en `src/features/referencia/server/referencia.ts`), el documento no se
   manda: va su encabezado y un aviso de que es referencia y no soporte. La página del proyecto
   lo marca en la lista de documentos para que quien lo subió lo pueda quitar.
2. **PDF a texto.** Los PDF más pesados pasan de archivo a texto extraído hasta que caben las
   páginas, los bytes y los tokens.
3. **Reparto parejo.** Los textos cortos van completos y los largos se recortan todos al mismo
   tope.
4. **Muestras y omisión.** Si el reparto baja de 2.000 tokens por texto, el evaluador
   reserva hasta 2.000 por soporte prioritario y admite muestras de al menos 1.000 tokens
   para los demás textos largos. La prioridad se estima por la categoría de Hugo o el nombre (MGA, documento
   técnico, presupuesto y cronograma). Si tampoco caben, primero se omiten los anexos
   largos de mayor tamaño y se vuelve a repartir. Los otros agentes mantienen el umbral
   de 2.000 tokens. Cada omitido lleva un encabezado y un aviso en el contexto.

5. **Evidencia de secciones posteriores.** En la evaluación, `src/lib/ai/muestras-expediente.ts`
   busca en textos recortados con espacio para al menos 3.000 caracteres. Prepara una consulta
   por requisito con el nombre, la descripción y las preguntas aplicables (hasta 400 caracteres).
   Reutiliza un índice BM25 local por lote de hasta 800 tramos. Considera hasta cuatro
   coincidencias por consulta y lote. Conserva al menos la mitad del espacio para el inicio y
   añade fragmentos literales con página o posición. Si no encuentra coincidencias usa el
   recorte habitual. Los omitidos quedan fuera de esta búsqueda y los veredictos se siguen
   consolidando por votación.

El evaluador registra la cobertura de la primera corrida por versión en
`evaluacion_versiones.cobertura`. Se distingue el archivo original, texto extraído,
lectura por lotes, recorte, omisión por espacio, falta de texto y copia de referencia. Esto mide qué se
envió al modelo. La extracción puede haber resumido información antes del reparto.

`ExpedienteDemasiadoGrandeError` queda para lo que omitir no arregla: escaneados o imágenes que
superan páginas o bytes, o un expediente en el que no cabe ni un documento.

## Límites conocidos

- El reparto no cuenta los encabezados ni las notas de recorte (unos cientos de tokens).
- Omitir el más pesado puede dejar sin leer un soporte central (por ejemplo, el documento técnico
  del proyecto). La evaluación con DeepInfra usa la lectura por lotes para evitar esa omisión.
  Los otros agentes mantienen el reparto directo.
- La huella reconoce solo copias exactas del archivo. Una versión distinta o un PDF re-exportado
  del mismo documento no se reconoce.
