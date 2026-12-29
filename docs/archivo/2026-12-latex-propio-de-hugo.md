# LaTeX propio de Hugo: qué se midió antes de publicarlo

En producción desde el 2026-12-28, solo en los chats de un proyecto. Cómo funciona hoy está en
[Documentos de Hugo](../producto/documentos-de-hugo.md#latex-propio).

## Con Qwen local

Con Qwen local, en Estructuración y con el expediente de Risaralda: los cuatro diseños de
`test/fixtures/chat-latex-risaralda.json`, dos veces cada uno, y cada PDF abierto a mano.

| | Figuras escritas por Hugo | Figuras con datos | Más `corregirBarras` |
|---|---|---|---|
| Salieron con LaTeX | 4 de 4 | 7 de 8 | 8 de 8 |
| Compilaron a la primera | 2 de 4 | 3 de 8 | 7 de 8 |

La primera columna es una sola ronda. Que compilara no bastaba: el Gantt salió sin meses, el organigrama con rótulos
montados y la matriz con riesgos en otra celda que la de su lista. La carta, probada tres veces, salió siempre con
`generarDocumento`.

Lo que siguió pasando:

- Un plegable de la última ronda salió con «,enhanced,breakable» impreso en cada columna: un corchete mal
  cerrado que compila. Ningún control lo detecta.
- El organigrama se dibuja bien, pero quién le responde a quién lo decide Hugo y cambió entre corridas: arriba
  puso unas veces a la Gobernación y otras al contribuyente. El equipo tiene que revisarlo.

## Con DeepSeek

Con DeepSeek V4.1 Flash en DeepInfra, el modelo de producción, los 8 diseños salieron con LaTeX y 6 compilaron a la
primera, en 16 a 63 segundos. Las 2 cartas salieron con `generarDocumento`. Las cuadrículas coincidieron con sus
listas. Al abrir los PDF se corrigieron dos cosas, probadas después con los mismos datos:

- En un organigrama, un recuadro alto tapaba la línea del vecino y un proveedor parecía depender de la Gobernación.
  Ahora los recuadros de un nivel tienen el mismo alto.
- DeepSeek escribió un enlace con solo el nombre del archivo, que no abre. `sinEnlacesDocumento` también lo quita.

También con DeepSeek cambió quién va arriba en el organigrama.

## Con control de todo el documento y revisión de la página

El 2026-12-28 Hugo dijo que unas barras habían quedado verdes y seguían grises: no había cómo cambiarlas y él no veía la
página. Desde entonces controla el documento entero y otro modelo mira cada PDF. Medido primero con Qwen local, con los
tres diseños de `test/fixtures/chat-diseno-risaralda.json` y cada PDF abierto a mano:

| | Primera ronda | Última ronda |
|---|---|---|
| Cronograma a la medida | 287 s, sin cabecera ni fondo pedidos | 66 s, como se pidió (en la segunda ronda) |
| Afiche tabloide | 368 s, no salió con LaTeX | 147 s, como se pidió |
| Carta con marco | 149 s, sin el borde de arriba ni el de abajo | 117 s, como se pidió |

El pedido original, cambiar a verde las barras de un PDF ya hecho, tomó 65 s y quedó bien. Es una corrida por caso en cada
ronda. Lo que se corrigió entre rondas:

- Los logos no llegaban sin el membrete, y un fallo al armar el PDF volvía sin ningún error.
- La Garamond de Debian no trae la ñ en negrita. Va la de CTAN en `services/latex/letras/`.
- El revisor aprobó un marco de dos lados. Ahora recorre la página por partes.

### Con DeepSeek escribiendo y Claude Haiku mirando

Los tres diseños, dos veces cada uno: los seis salieron con LaTeX, en 41 a 132 segundos, y 2 de sus 24 compilaciones
fallaron. Con los PDF abiertos, los colores, las letras, los fondos y los marcos eran los pedidos. Quedaron detalles: el pie de una carta
sobre la línea del marco, que Haiku no vio, y un cronograma con una segunda página casi vacía, que Hugo sí avisó.

El cambio a barras verdes falló al principio: 1 de 2 y después 1 de 5 veces volvió a entregar el PDF gris diciendo que era
verde, porque la fuente guardada o un mensaje suyo en otro chat lo decían. Desde que `entregarArchivo` mira el PDF, 8 de 8
salieron verdes, en 24 a 53 segundos. En 4 de esas 8 cambió también el color de la cabecera sin que se lo pidieran.

## Pendiente

- Comprobarlo en producción con un pedido real: al publicarlo solo se verificó el despliegue.
- Medir con otro expediente, y `verDocumento` copiando el diseño de un archivo, que solo tiene pruebas automáticas.
- Llevar la libertad de diseño a Word, que sigue con las secciones de `generarDocumento`.
- Medir con DeepSeek el chat personal, donde está desde el 2026-12-29. Con Qwen local, un afiche tomó 193 s y salió como
  se pidió, salvo dos íconos negros sobre azul oscuro que el revisor no vio. Con los enlaces en el historial, Hugo se
  inventó un archivo y dijo que ya lo había cambiado. Con los nombres en una nota aparte (`notaArchivos`), 3 de 3 cambios
  salieron, en 33 a 38 s.
