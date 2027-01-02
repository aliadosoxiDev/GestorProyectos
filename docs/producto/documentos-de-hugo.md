# Documentos de Hugo: fichas, cartas e informes descargables

En el chat, en el hilo de la idea y en los hilos de Estructuración y Formulación, Hugo entrega
documentos en PDF (LaTeX) y Word (OOXML directo) y libros de Excel cuando el equipo los pide. El
código vive en `features/conversaciones/server/`: `generar-documento.ts` (herramientas, instrucciones
y fuente LaTeX), `docx-hugo.ts` (Word y estilo compartido), `generar-excel.ts` y `xlsx-hugo.ts` (Excel).

## Entrega primero

Un pedido como «sácame una fichita para la reunión» se resuelve en ese turno, en cualquier etapa y
aunque el proyecto no tenga idea todavía. Hugo no pregunta antes el formato ni los datos que faltan:
los deja entre corchetes y dice qué supuso. `REGLAS_DOCUMENTOS` trae qué lleva una ficha, un informe,
una carta y un acta, y cómo se redactan.

- Sin formato indicado salen PDF y Word. Si el compilador LaTeX no responde, queda el Word, aunque se
  haya pedido solo PDF.
- Al empezar cada turno la app despierta el compilador (`despertarCompilador`), que en Render se
  duerme y tarda entre 20 y 60 segundos en volver.
- Los términos de referencia para cotizar salen del chat como copia de trabajo: la carta y el Excel
  que llena el proveedor. La versión del expediente, con su Excel, sale de [Certificados](certificados.md).

## Herramientas

| Herramienta | Qué hace |
|---|---|
| `generarDocumento` | Arma el documento con el mismo contenido en cada formato |
| `generarExcel` | Arma un libro de hasta 8 hojas y 200 filas por hoja, con fórmulas, celdas amarillas para llenar y total |
| `editarDocumento` | Cambia un documento ya generado: Hugo solo escribe lo que cambia y sale un archivo nuevo |
| `leerDocumentoGenerado` | Devuelve el contenido guardado de un documento o de un Excel, para cambiarlo con precisión |
| `generarLatex` | Arma un PDF con LaTeX escrito por Hugo |
| `editarLatex` | Cambia trozos de ese LaTeX, o corrige el que no compiló, sin reescribirlo |
| `verDocumento` | Dice cómo se ve un PDF o una imagen, generado o del expediente. En el chat personal, solo los generados |
| `entregarArchivo` | Vuelve a ofrecer la descarga de un archivo de cualquier chat del proyecto, si todavía existe. Solo en los chats de un proyecto |

Cada llamada guarda junto a los archivos un `.json` con el contenido como lo escribió Hugo
(`rutaFuente` en `features/conversaciones/documentos.ts`). Los formatos de una misma llamada
comparten nombre, así que el PDF o el Word sirven para editar. Los documentos anteriores a este
guardado no se pueden editar: Hugo los vuelve a generar. Un Excel se cambia leyéndolo y generándolo
de nuevo.

## Lo que pidieron quitar

Al generar o cambiar un documento, Hugo declara en `noDebeDecir` lo que el equipo pidió quitar, no mencionar o
corregir, con el dato viejo («12 municipios», «contribuyente»). `pasajesPorQuitar` lo busca en el título, las
tablas, el texto, las firmas y el membrete, sin importar tildes ni mayúsculas. Si algo sigue, el documento no
se genera y Hugo recibe los pasajes para corregirlos.

- Al generar, la lista es obligatoria en lo que lee el modelo. Opcional, no la llenaba en una de cada tres
  correcciones. Si aun así falta, la llamada no se devuelve.
- Solo encuentra lo que Hugo declara y como lo declara: un dato viejo escrito con otras palabras pasa.
- No revisa los documentos en LaTeX propio ni los Excel.

## LaTeX propio

`generarDocumento` arma secciones con un orden fijo. Para un diseño que no cabe ahí, o uno a gusto del equipo, Hugo
escribe el LaTeX (`generar-latex.ts`), lo compila, recibe cómo se ve y lo corrige. Solo sale en PDF.

### Cuánto controla

| Nivel | Qué escribe Hugo | Qué pone la app |
|---|---|---|
| Cuerpo | El contenido | Página carta, letra, membrete y pie (`plantilla-latex.ts`, la misma de `generarDocumento`) |
| Cuerpo y preámbulo | Además márgenes, letra, colores, membrete y títulos | Lo que Hugo no cambie |
| Documento completo | Todo, desde `\documentclass` | Nada. Deja a la mano `figuras.tex` y los logos |

- El cronograma, el organigrama y la matriz de riesgos se pueden pedir con datos (`figuras-latex.ts`) y la app los
  dibuja: escritos por el modelo salían con más errores. Son atajos. Si el diseño pide otra cosa, Hugo dibuja la figura.
  El cronograma acepta color por barra, color de cabecera, sin cuadrícula y opciones de `pgfgantt`.
- Las letras son las que instala `services/latex/Dockerfile`. Una letra nueva se agrega ahí y en `REGLA_LATEX`.

### Cómo mira la página

- Después de compilar, otro modelo mira el PDF (`ver-documento.ts`) y lo compara con los últimos tres mensajes del equipo
  y con los puntos que Hugo quiso comprobar. Lo que no se cumple le llega como aviso para corregirlo.
- Mira el modelo local, si el que está cargado ve imágenes, o Claude Haiku con la llave del OCR (`modeloVision`). Sin
  ninguno de los dos, el PDF sale igual y Hugo sabe que nadie lo miró. Un PDF de más de 25 páginas no se mira.
- `verDocumento` contesta cómo se ve un archivo del expediente (PDF, PNG o JPEG), para copiar su diseño.

- `entregarArchivo` mira también un PDF de antes contra lo que piden ahora y no lo entrega si no cumple. Hugo había
  vuelto a dar un PDF gris como verde porque en otro chat decía que ya lo era. Si insiste, sale.

### Límites

- Corrige hasta cuatro veces y a los cinco fallos de compilación seguidos entrega con `generarDocumento`. No pide más
  retoques después de 170 segundos ni compila después de 230, porque el turno no puede pasar de cinco minutos.
- Una edición que deja el documento igual se rechaza. Antes salía el mismo PDF y Hugo decía que ya lo había cambiado.
- Lo que no puede salir de la oficina y las rayas se buscan en el texto del PDF, no en la fuente: en
  TikZ `--` es una línea. Lo primero impide la entrega y lo segundo es un aviso.
- También recibe avisos del contenido fuera del margen, de las letras que la fuente no tiene, de los textos montados
  (`src/lib/documentos/solapes-pdf.ts`) y de una última página casi vacía.
- `corregirBarras` deshace las barras duplicadas y separa `\\` de un `[dato]` que sigue, que TeX lee como una medida.

El revisor se equivoca a veces. En el organigrama, quién le responde a quién lo decide Hugo y cambia entre un
pedido y otro. Hay que revisar el PDF antes de enviarlo. Las mediciones están en
[el registro del LaTeX propio](../archivo/2026-12-latex-propio-de-hugo.md).

## Una página

Con `unaPagina` (fichas y resúmenes) el PDF se diagrama compacto y se cuentan sus páginas. Si no cupo
se arma una vez más con letra de 9 puntos, y si aun así se pasa, Hugo recibe el aviso para recortarlo.
Solo se mide el PDF: el Word usa letra menor y puede quedar distinto.

## Para afuera o para el equipo

`para` dice si el archivo lo puede ver alguien fuera del equipo. Si no se indica, un documento se trata como
externo. En uno externo el código busca lo que no puede salir (`domain/uso-externo.ts`: Hugo, los botones y
chats de la aplicación, comentarios internos, el fortalecimiento de la gerencia) y no lo genera hasta que
Hugo lo reescriba. Es una lista de casos conocidos: no reemplaza leer el documento antes de enviarlo.

Tampoco debe nombrar archivos del expediente (`.pdf`, `.xlsx`), que quien lo recibe no tiene. Eso es un aviso y no
frena la entrega, porque puede ser un anexo que va con el documento. Vale también para el Excel externo.

Recibe otros dos avisos, con la misma regla:

- **Cómo le dice el equipo a sus archivos.** El código con que empieza el nombre de un archivo del expediente («06a») o
  el mes («el cuadro de diciembre»). Los códigos se sacan de los nombres del expediente de cada proyecto.
- **Datos sin cerrar**, como «por definir» o «por conciliar». Entre corchetes no cuenta, porque es
  el espacio que llena quien lo recibe, salvo que hable del expediente, del alcance vigente o de validar algo. Tampoco
  cuenta una celda que solo dice «Por definir», como el contribuyente en una ficha.

El LaTeX propio no recibe estos dos avisos.

## Lo que propone Hugo

En una solicitud o una carta, Hugo a veces agrega condiciones que nadie le pidió. A una firma le pidió cinco años de
experiencia y tres estudios, y el equipo se enteró al preguntar de dónde salían. Ahora las declara en `propuesto` y **la
aplicación las muestra bajo la respuesta**, en los hilos y en el chat de inicio (`notaPropuesto` en
`features/conversaciones/documentos.ts`).

- Se guardan con el documento. Si otro día preguntan de dónde salió una, Hugo lo lee con `leerDocumentoGenerado`.
- Al editar solo se muestran las nuevas. Las que se quitaron del texto dejan de estar guardadas.
- No sale en un documento interno, en un Excel ni en LaTeX.

- No van las que las instrucciones ya mandan pedir en una cotización, como la vigencia de doce meses.

El código no puede saber si una condición tiene fuente: depende de que Hugo la declare. La medición está en
[Medir a Hugo](../operaciones/eval-chat.md#condiciones-que-hugo-agrega). Los errores conocidos y cuáles detecta el
código están en `test/errores-plantados.test.ts`: uno nuevo se agrega ahí aunque nada lo detecte.

## Plazos y cronogramas

Un plazo en meses se cuenta de fecha a fecha, aunque el cronograma dibuje cada mes con cuatro semanas. Al correr un
cronograma, lo que terminaba junto con un contrato sigue terminando con él, y un plazo que se cuenta desde un hecho, como la
constitución de la fiducia, se mueve con ese hecho. Es una instrucción, no un control del código: casi siempre se cumple y
las fechas se revisan antes de enviar. La medición está en
[Medir a Hugo](../operaciones/eval-chat.md#plazos-y-relectura).

En un cronograma por semanas hecho con código, Hugo escribe la fecha de inicio y la de fin de cada actividad y **el código
decide las casillas**: se pinta toda la que toque el rango, y dos actividades seguidas pueden compartir una. Un Excel
nuevo lleva también las dos fechas en columnas. Antes ubicaba las casillas razonando y a veces gastaba ahí todo el tope de
salida ([los números](../operaciones/eval-chat.md#pedidos-que-se-cortan)).

Si el Excel ya existe, Hugo cambia el original y conserva sus hojas, columnas y colores. Si una fecha pedida choca con un
plazo, lo dice en la respuesta: qué choca, qué puso y qué debe confirmar el equipo. Eso son instrucciones.

**Para cambiar las fechas de un cronograma que ya existe, Hugo no escribe código ni calcula semanas.** Tiene dos herramientas
(`expediente/server/herramienta-cronograma.ts`):

- `leerCronograma` da cada actividad con su fila, sus textos y las fechas que cubre su barra, y aparte los títulos, las notas y
  las convenciones con su celda.
- `cambiarCronograma` recibe las fechas que dio el equipo y qué actividad arrastra a las demás. El código corre el resto lo
  mismo, conserva las duraciones y pinta las casillas (`domain/cambio-de-cronograma.ts`). Cambia los meses del encabezado y
  agrega meses al final si no caben. Las demás hojas, los colores, las notas y el resumen quedan como estaban.

Con el archivo, la herramienta le devuelve a Hugo lo que el equipo tiene que saber:

| Qué | Cómo sale |
|---|---|
| Actividades que quedaron en días que ya pasaron y cuya fecha nadie dio | Las compara con hoy |
| Fechas que Hugo puso por su cuenta | Van en `ajustes`, con su motivo. Si las pasa como del equipo, el código mira si el día está en lo que escribieron en el chat (`domain/fechas-dichas.ts`). Las que daban lo mismo al correrse no cuentan |
| Cuándo vence un plazo en días hábiles | Lo cuenta con los festivos de Colombia (`lib/dias-habiles.ts`) |
| Actividades anteriores al primer mes | Quedan sin barra |
| Actividades que no se movieron porque iban antes | Las separa el código cuando Hugo pide correr «las que siguen» |
| Barras cuyo último mes no se pintó | En un cronograma de una columna por mes, si solo lo toca una semana o menos |

- **Que Hugo lo diga en la respuesta sigue siendo una instrucción.**
- **Si dos fechas del equipo piden corrimientos distintos, lo demás va con la actividad más larga.** Si Hugo escoge otra, la
  herramienta se lo dice una vez y, si insiste, lo hace. Pasó al medir: corrió todo con la firma del contrato y no con su
  ejecución, y el cierre quedó tres semanas tarde.
- **Hugo siempre dice si se corren todas o solo las que siguen, y el código las separa.** Siguen las que empezaban con la que
  arrastra o después. Si esa solo cambia de duración, siguen las que empezaban después y terminaban con ella o más tarde.
- **El calendario no corta barras.** Empieza en el mes donde caben todas. Si Hugo pide otro y corta alguna, se le devuelve una
  vez. Si insiste, porque el equipo pidió ese mes, sale con el aviso.
- **También lee y conserva los cronogramas marcados con X**, un chulo o un punto en vez de color. Si la marca va encima del
  color, se mueven los dos. Otro texto dentro del calendario, como «Fase 1», no se mueve y sale el aviso.
- **En un cronograma de una columna por mes, seis meses se ven como seis.** Del 3 de mayo al 2 de noviembre se pinta de mayo a
  octubre. Si el equipo dio ese fin, noviembre sí se pinta.
- **Las fechas de las notas las pone el código.** Hugo escribe `{inicio 3.10}` o `{fin 3.10}` y sale la fecha en que quedó la
  actividad (`domain/fechas-en-textos.ts`). Si escribe una con el mes en letras que no es de una actividad, ni la dio el equipo,
  ni estaba en la hoja, se le devuelve una vez. Si insiste, sale con el aviso. Lo mismo si cuenta un plazo desde un día que
  nadie dio. No revisa las fechas en números, los meses sin día ni los «Mes 1 a Mes 14».
- **Con el archivo entregado, no lo vuelve a abrir.** La respuesta le dice si los textos se leen completos, y buscar ese archivo
  o abrir otra vez el original se le devuelve una vez. En una medición gastó ahí tres minutos.
- **Un cronograma que la herramienta sabe correr no sale pintado con código.** Si ya lo leyó con `leerCronograma`, abrirlo con
  `ejecutarCodigo` se le devuelve una vez, sin correr nada: si era para otra cosa, repite la llamada. Si un script le mueve las
  fechas y conserva las mismas actividades, el Excel se devuelve para `cambiarCronograma`. Si insiste, a la tercera sale con el
  aviso de que se movió con código. Agregar o quitar actividades sí va con código. Pasó en producción el 31 de diciembre: leyó
  el cronograma, dudó de cómo se corrían las demás y lo pintó a mano, todo cuatro meses exactos.
- **Lo que no sabe leer lo devuelve a `ejecutarCodigo`**: meses sin año, como los «MES 0» de la plantilla de la app, semanas
  rotuladas con el día en que empiezan, otras columnas a la derecha cuando faltan meses, barras con formato condicional y archivos que no son `.xlsx` ni `.xlsm`.
- **Si las actividades van numeradas, lo que no tiene número no se corre.** Así no toca el resumen de plazos del final.
- **Un informe de una casilla sigue siendo de una**, la que más días le cubre. Las demás barras pueden tocar una más.

**Antes de entregar un Excel hecho con `cambiarCronograma` o con `ejecutarCodigo`, el código lo revisa** (`domain/revision-de-libro.ts`):

| Qué compara | Con qué |
|---|---|
| Las hojas | Las del libro del que salió |
| Dónde empieza y termina cada barra | Las `fechas` que Hugo declara del pedido y las que el archivo trae en columnas |
| El largo de la barra | Los meses que dice la actividad, como «plazo: 14 meses» |
| Los meses del encabezado | Que el año corresponda |
| Las casillas de cada actividad | Las del original |

- **Si no cuadra, no se entrega.** Hugo recibe la lista y corrige, hasta dos veces por turno. A la tercera se entrega y la
  lista sale bajo la respuesta, en «Revisa esto en el Excel antes de usarlo».
- **Si el tiempo del turno se acaba antes de la corrección**, sale el último Excel que se había devuelto, con su lista
  (ver [agentes de fase](agentes-de-fase.md)).
- **Si una actividad cambió de largo o se quedó sin barra**, el archivo se entrega y ese aviso también sale: puede ser lo
  que pidieron. No sale si las fechas declaradas ya lo explican.
- **Si algo empieza antes que el contrato de su responsable** y en el original no, sale el aviso: los términos de referencia
  que hace la gerencia, dos semanas antes de contratarla. Mira la columna de responsable y, entre sus actividades, la
  que dice durar más meses. Sin esa columna o sin ese plazo escrito, no lo revisa.
- **En unas celdas unidas cuenta el color de la primera.** openpyxl se lo quita a las demás al guardar, y el control avisaba
  que un resumen había perdido sus barras.
- **Si movió barras y no declaró fechas**, se le piden. Si no declara todas, las que falten no se comparan.
- **Si no puede leer las semanas**, lo dice. Lo que ya venía mal en el original no se le atribuye a Hugo.

## Repaso después de un cambio

`editarDocumento` compara la versión nueva con la anterior (`domain/repaso-documento.ts`) y le devuelve a Hugo:

- **Qué cambió y qué secciones siguen iguales.** Hugo cuenta solo lo que está en `cambios`.
- **Dos tablas con los mismos datos**, como la ficha del inicio y una sección de datos generales. También al generar.
- **Otra versión más reciente.** Si en el chat se entregó después un documento de nombre parecido, recibe cuál es y sus
  secciones, para no perder lo que trae. El aviso sale también en `leerDocumentoGenerado`.

El parecido se mide con las palabras del nombre del archivo y solo dentro del mismo chat. El repaso no compara un
documento con su Excel ni comprueba que estén todos los ítems: eso hay que revisarlo antes de enviarlo.

## Tildes y eñes

DeepSeek escribe a veces sin tildes todo lo que va en una herramienta. Antes de armar el PDF, el Word o el Excel,
`restituirTildes` (`src/lib/ai/restituir-tildes.ts`) busca palabras que siempre llevan tilde o eñe. Si encuentra,
otra llamada al modelo corrige esos textos y el código acepta solo cambios de tildes y eñes, palabra por palabra. Un
documento bien escrito no gasta nada. La fuente se guarda corregida, así que editar un documento viejo también lo arregla.

- Los certificados, los formatos y el documento técnico que redacta Hugo pasan por la misma función.
- En LaTeX no se corrige solo, porque una palabra puede ser el nombre de un estilo: se devuelve para escribirlo bien.
- Si el corrector falla, se reponen las palabras con una sola forma posible y Hugo avisa que hay que revisar.
- Los archivos que hace `ejecutarCodigo` no pasan por aquí.

## Excel

Hugo escribe la fórmula de una columna con los títulos de las otras, por ejemplo
`{Cantidad} * {Valor unitario}` o `PROMEDIO({Proveedor 1}, {Proveedor 2})`. `domain/hoja-calculo.ts` la
convierte en la fórmula de cada fila y calcula su valor, así que la vista previa y Excel muestran lo
mismo. Una celda queda en blanco, y no en cero, mientras le falte un dato. No necesita el sandbox de
Python. Para copiar o cruzar cientos de filas de los libros del expediente sigue haciendo falta
[`ejecutarCodigo`](../planes/2026-12-hugo-ejecuta-codigo.md). En un Excel externo no va la hoja de fuentes.

**Lo que el código revisa en un Excel de `generarExcel`** antes de entregarlo:

- **Un ítem que se queda sin cuenta.** Si un proveedor no cotizó, `({A} + {B} + {C}) / {Cotizan}` deja la fila vacía y el total baja. Se
  devuelve una vez con la fila y la casilla que falta. Si Hugo insiste, sale con el aviso. Lo que llena otra persona no cuenta.
- **Filas y cifras copiadas de un libro.** Las compara con los libros que Hugo abrió en el turno (`domain/cotejar-filas.ts`). Si falta
  una sede de un municipio o una cantidad cambió, se devuelve una vez con los nombres. No falta la fila que está en otra hoja aparte
  («Solo en Secretaría») ni la que queda fuera de un tope que dice el título («más de 50 estudiantes»). Lo que no alcanzó a comparar lo dice.
- **Una cifra sin fuente.** Reconoce por sus datos de qué hoja salió cada columna, aunque se llame distinto. Si esa hoja no trae la fila y
  hay una cifra, se devuelve: con una hoja por año, repetir en 2026 la matrícula de 2025 de una sede que ya no está.
- **Cómo lee las cifras** (`domain/datos-excel.ts`): «1.204» en una columna de estudiantes son mil doscientos cuatro, y un porcentaje
  sin su signo se devuelve. `PROMEDIO`, `MIN`, `MAX` y `SUMA` pasan por alto «NO COTIZADO», como Excel.
- **Un total que suma valores por unidad**, sin multiplicarlos por la cantidad.
- **Una columna «con IVA» que solo da el impuesto.** La calcula con $1 en cada casilla, porque en un cuadro para cotizar van vacías y
  el error solo se vería cuando el proveedor lo llene. También una tarifa dividida dos veces entre 100, que se ve como «0 %».

La respuesta de la herramienta trae en `cuentas` lo que dio cada fórmula. Antes Hugo no lo veía: contestó 2.346 millones y el
Excel sumaba 2.169.

**Lo que revisa en un Excel hecho con código**, el corredor lo mira dentro del sandbox (`services/codigo/revision_excel.py`):

| Qué encuentra | Qué pasa |
|---|---|
| Una fórmula que da error y en el original no | Ese archivo no sale. Los demás de la misma ejecución, sí |
| Un valor guardado distinto del que da la fórmula, un total que suma también los subtotales, una fórmula que apunta a otra fila, una que dejó de serlo, cifras en texto dentro de una suma o de una cuenta («1.027» entre docentes da 0 o 27 según el idioma del computador), un total sin nombre, una tarifa de IVA dividida dos veces entre 100, una columna nueva escrita a mano que es una cuenta de otras dos, un rótulo con el porcentaje de antes | Se devuelve hasta dos veces, y luego sale con el aviso |
| Lo que ya venía mal, las filas y columnas del original que no están, un libro hecho de nuevo que no trae las hojas o las fórmulas del original, lo que se perdió al guardar, lo que no se pudo comparar | Sale de una, con el aviso bajo la respuesta |

- **Escribe lo que openpyxl no sabe escribir** (`escribir_excel.py`): el valor de cada fórmula, para que la vista previa no salga
  vacía, y en los libros nuevos el ajuste a una página de ancho. Al agregar filas, las listas, los filtros, los colores y las tablas las cubren.
- **Arregla solo lo que tiene una única respuesta**, sin devolvérselo a Hugo: un código que quedó como «215000592694.0», un factor de
  1,63 que se ve 2 por su formato, una fecha con el formato en español (`dd/mm/aaaa`, que Excel muestra como día de la semana) y una
  nota larga en una columna angosta. Si un código perdió el cero del comienzo y el original lo tiene, se devuelve con el correcto.
- **Distingue un libro nuevo de uno editado** por su fecha de creación. Con uno nuevo no habla de filas perdidas, salvo que traiga todos
  los encabezados y casi todas las filas de una hoja del original y le falten fórmulas, en esa hoja o en otra que no está: ahí avisa qué
  no trae. Que una hoja o el archivo se llamen igual no basta.
- **Escribe el archivo en el orden que pide Excel.** Con otro orden, o con el filtro de una tabla sobre su fila de totales, Excel dice que
  hay que repararlo. `services/codigo/pruebas/esquema.py` lo comprueba en cada libro de las pruebas.
- **Un Excel para alguien de afuera** (`para: "externo"`) no sale con una hoja Fuentes ni con nombres de archivos del equipo. Si la
  corrección no lo repite, se sigue revisando como externo.
- **Lo que Hugo hizo en el turno sigue en `salida/`**, también lo de `generarExcel`. Puede abrirlo para comprobarlo o corregir unas celdas sin
  repetir todo el script. Si de cuatro archivos uno se devuelve, los otros tres salen con la corrección.
- **Lo que ningún control mira**: una cifra que Hugo escribe mal en la respuesta aunque el Excel esté bien, y el criterio con que armó el cuadro.

Los errores que cada control atrapa, y los que nadie atrapa todavía, están en `test/errores-plantados.test.ts`. Cómo se mide está en
[Medir a Hugo](../operaciones/eval-chat.md).

## Membrete, logos y diseño

- El membrete lleva siempre los logos de Aliados Oxi y la Sociedad de Mejoras de Pereira
  (ProRisaralda), que vienen con la app (`src/lib/documentos/aliados.png` y
  `src/lib/documentos/smp.png`), y en los hilos de un proyecto, los demás logos del expediente cuyo
  nombre empieza por «Logo» (los mismos que usan las solicitudes de cotización, con
  `logosDelExpediente` en `src/lib/documentos/imagenes.ts`). Hugo puede elegir otros por nombre
  (`membrete.logos`, hasta tres además de los institucionales) o quitar los institucionales si se le
  pide.
- El nombre y el lema de la derecha se cambian con `membrete.entidad` y `membrete.lema`, por
  ejemplo para firmar como la unión temporal.
- `orientacion` (horizontal para tablas anchas), `color` (color principal en hexadecimal para
  títulos, membrete y viñetas, negro por defecto y otro solo si el equipo lo pide), `colorTabla` (color de fondo de las cabeceras de tabla en
  hexadecimal, gris claro `#E5E7EB` por defecto, con texto blanco automático si es oscuro) y
  `piePagina` ajustan el resto.
- Una sección puede llevar una imagen PNG o JPEG del expediente (`imagen`, con ancho y pie) o una gráfica
  PNG que Hugo hizo con `ejecutarCodigo` en el mismo turno. La gráfica no se entrega además suelta. La explicación va debajo, en `textoDespues`.
- Los nombres se buscan sin tildes, mayúsculas ni extensión, o por un trozo que solo tenga una
  imagen (`buscarImagen`). Si una no está, no se genera nada y Hugo recibe la lista de imágenes
  disponibles para decírselo al equipo. En el chat personal no hay expediente, así que solo van los
  logos institucionales.

## Adjuntar desde el compositor

El + del compositor de Hugo (Ideación, Estructuración y Formulación) ofrece cinco opciones:

| Opción | Qué pasa |
|---|---|
| **Archivo para este chat** | Hugo lo lee o lo ve en ese chat. No entra al expediente |
| **Traer de Drive** | Se elige en el selector de Google y queda una copia para ese chat. Solo sale si el selector está configurado |
| **Documento del expediente** | Señala uno que ya está. También se abre al escribir `@` y una palabra del nombre |
| **Agregar al expediente** | Se sube igual que desde su carpeta (versiones, huella y extracción de texto) y el mensaje lo nombra («Adjunté al expediente: …») |
| **Crear documento** | Abre los comandos `/` |

Una captura pegada en el campo entra como archivo para este chat. Si lo pegado también trae texto, como unas celdas de
Excel, se pega el texto.

### Comandos

Al escribir `/` sale una lista de pedidos frecuentes: `/ficha`, `/carta`, `/acta`, `/informe`, `/cotización`, `/excel`,
`/corregir` y `/falta`. También se busca por la descripción y sin tildes. Elegir uno escribe el comienzo del pedido en el
campo para completarlo, y no envía nada. Hugo recibe lo mismo que se ve, así que pedirlo con otras palabras da igual
resultado. Están en `features/agentes/domain/comandos.ts`. No hay uno de certificados, porque esos se preparan en su carpeta.

### Archivos de un chat

- Son material de trabajo y no soportes. Hugo los usa para contestar, pero no los cita como soporte de un requisito, del
  alcance ni de una cifra. La ideación, la evaluación, el presupuesto y la redacción no los leen.
- Debajo del mensaje queda **Pasar al expediente**. Guarda una copia como soporte, o reconoce el documento idéntico si ya
  estaba. Con el proyecto cerrado el botón no sale.
- Un archivo que ya está en el expediente se reconoce al adjuntarlo: por su contenido idéntico o, si vino de Drive, por ser
  el mismo que sincroniza la carpeta. Sale «En el expediente» y no se ofrece pasarlo. Si la copia del expediente es
  distinta, se adelanta la sincronización y Hugo sabe que pueden diferir (`server/registrar-adjunto.ts`).
- Caben 10 por mensaje, con los mismos tipos y el mismo peso del expediente. Las fotos de más de 3,5 MB se reducen en
  el navegador.
- Las imágenes las ve el modelo que conversa: Claude, DeepSeek V4.1 o el local si el worker dice que ve
  (`modeloVeImagenes`). Si no ve, lee lo que transcribió el OCR. En cada turno van las últimas 6.
- De lo recién adjuntado Hugo recibe el comienzo del texto, hasta 12.000 caracteres por archivo, y sigue con
  `leerArchivoDelChat`. Los libros los abre también con `verHojasExcel` y `ejecutarCodigo`.
- Si un archivo se llama igual que un documento del expediente, Hugo lo ve con la marca «(del chat)».
- Lo que se sube para un mensaje que no se envía se borra al día siguiente (`limpiar-borradores`).
- Mientras Hugo espera respuesta a sus preguntas sobre la idea, el + no ofrece archivos para el chat: el ideador no los lee.

La tabla es `adjuntos_chat`. El código está en `features/agentes/`: `components/use-adjuntos.tsx`,
`server/adjuntos-del-turno.ts` y `server/adjunto-al-expediente.ts`.
