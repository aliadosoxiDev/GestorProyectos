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
| `generarLatex` | Arma un PDF con LaTeX escrito por Hugo. Solo en los chats de un proyecto |
| `editarLatex` | Cambia trozos de ese LaTeX, o corrige el que no compiló, sin reescribirlo |
| `entregarArchivo` | Vuelve a ofrecer la descarga de un archivo de cualquier chat del proyecto, si todavía existe. Solo en los chats de un proyecto |

Cada llamada guarda junto a los archivos un `.json` con el contenido como lo escribió Hugo
(`rutaFuente` en `features/conversaciones/documentos.ts`). Los formatos de una misma llamada
comparten nombre, así que el PDF o el Word sirven para editar. Los documentos anteriores a este
guardado no se pueden editar: Hugo los vuelve a generar. Un Excel se cambia leyéndolo y generándolo
de nuevo.

## LaTeX propio

`generarDocumento` arma secciones con un orden fijo. Para un Gantt, un organigrama, un plegable o una matriz
con celdas combinadas, Hugo escribe el cuerpo en LaTeX (`generar-latex.ts`) y la app pone la página, la letra,
el membrete y el pie (`plantilla-latex.ts`, la misma de `generarDocumento`). Solo sale en PDF.

- Si no compila, Hugo recibe los errores con la línea de lo que escribió y corrige el borrador. A los tres
  intentos fallidos entrega con `generarDocumento`.
- Lo que no puede salir de la oficina y las rayas se buscan en el texto del PDF, no en la fuente: en
  TikZ `--` es una línea. Lo primero impide la entrega y lo segundo es un aviso.
- El cronograma, el organigrama y la matriz de riesgos los dibuja la app con datos (`figuras-latex.ts`): Hugo pasa
  las actividades, los jefes o las valoraciones y en el cuerpo solo pone `\cronograma`, `\organigrama` o
  `\matrizriesgos`. La celda y el color de un riesgo salen de su probabilidad y su impacto.
- Hugo recibe avisos del contenido fuera del margen, de las letras que la fuente no tiene, de los textos montados
  (`src/lib/documentos/solapes-pdf.ts`) y de una última página casi vacía. Corrige hasta dos veces por turno.
- Si el modelo manda todas las barras duplicadas, `corregirBarras` las deshace antes de compilar.

### Medición del 2026-12-28

Con Qwen local, en Estructuración y con el expediente de Risaralda: los cuatro diseños de
`test/fixtures/chat-latex-risaralda.json`, dos veces cada uno, y cada PDF abierto a mano.

| | Figuras escritas por Hugo | Figuras con datos | Más `corregirBarras` |
|---|---|---|---|
| Salieron con LaTeX | 4 de 4 | 7 de 8 | 8 de 8 |
| Compilaron a la primera | 2 de 4 | 3 de 8 | 7 de 8 |

La primera columna es una sola ronda. Que compilara no bastaba: el Gantt salió sin meses, el organigrama con rótulos
montados y la matriz con riesgos en otra celda que la de su lista. La carta, probada tres veces, salió siempre con
`generarDocumento`.

Lo que sigue pasando:

- Un plegable de la última ronda salió con «,enhanced,breakable» impreso en cada columna: un corchete mal
  cerrado que compila. Ningún control lo detecta.
- El organigrama se dibuja bien, pero quién le responde a quién lo decide Hugo y cambió entre corridas: arriba
  puso unas veces a la Gobernación y otras al contribuyente. El equipo tiene que revisarlo.

Con DeepSeek V4.1 Flash en DeepInfra, el modelo de producción, los 8 diseños salieron con LaTeX y 6 compilaron a la
primera, en 16 a 63 segundos. Las 2 cartas salieron con `generarDocumento`. Las cuadrículas coincidieron con sus
listas. Al abrir los PDF se corrigieron dos cosas, probadas después con los mismos datos:

- En un organigrama, un recuadro alto tapaba la línea del vecino y un proveedor parecía depender de la Gobernación.
  Ahora los recuadros de un nivel tienen el mismo alto.
- DeepSeek escribió un enlace con solo el nombre del archivo, que no abre. `sinEnlacesDocumento` también lo quita.

También con DeepSeek cambió quién va arriba en el organigrama. Falta medir con otro expediente y decidir si va también
al chat personal.

## Una página

Con `unaPagina` (fichas y resúmenes) el PDF se diagrama compacto y se cuentan sus páginas. Si no cupo
se arma una vez más con letra de 9 puntos, y si aun así se pasa, Hugo recibe el aviso para recortarlo.
Solo se mide el PDF: el Word usa letra menor y puede quedar distinto.

## Para afuera o para el equipo

`para` dice si el archivo lo puede ver alguien fuera del equipo. Si no se indica, un documento se trata como
externo. En uno externo el código busca lo que no puede salir (`domain/uso-externo.ts`: Hugo, los botones y
chats de la aplicación, comentarios internos, el fortalecimiento de la gerencia) y no lo genera hasta que
Hugo lo reescriba. Es una lista de casos conocidos: no reemplaza leer el documento antes de enviarlo.

## Excel

Hugo escribe la fórmula de una columna con los títulos de las otras, por ejemplo
`{Cantidad} * {Valor unitario}` o `PROMEDIO({Proveedor 1}, {Proveedor 2})`. `domain/hoja-calculo.ts` la
convierte en la fórmula de cada fila y calcula su valor, así que la vista previa y Excel muestran lo
mismo. Una celda queda en blanco, y no en cero, mientras le falte un dato. No necesita el sandbox de
Python. Para copiar o cruzar cientos de filas de los libros del expediente sigue haciendo falta
[`ejecutarCodigo`](../planes/2026-12-hugo-ejecuta-codigo.md). En un Excel externo no va la hoja de fuentes.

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
  títulos, membrete y viñetas), `colorTabla` (color de fondo de las cabeceras de tabla en
  hexadecimal, gris claro `#E5E7EB` por defecto, con texto blanco automático si es oscuro) y
  `piePagina` ajustan el resto.
- Una sección puede llevar una imagen PNG o JPEG del expediente (`imagen`, con ancho y pie) o una gráfica
  PNG que Hugo hizo con `ejecutarCodigo` en el mismo turno. La gráfica no se entrega además suelta. La explicación va debajo, en `textoDespues`.
- Los nombres se buscan sin tildes, mayúsculas ni extensión, o por un trozo que solo tenga una
  imagen (`buscarImagen`). Si una no está, no se genera nada y Hugo recibe la lista de imágenes
  disponibles para decírselo al equipo. En el chat personal no hay expediente, así que solo va el
  logo de Aliados.

## Adjuntar desde el compositor

El + del compositor de Hugo (Ideación, Estructuración y Formulación) ofrece **Adjuntar al
expediente**: los archivos se suben al expediente igual que desde su carpeta (versiones, huella
y extracción de texto) y el mensaje los nombra («Adjunté al expediente: …») para que Hugo los use.
El código está en `features/expediente/components/adjuntar-al-expediente.tsx`.
