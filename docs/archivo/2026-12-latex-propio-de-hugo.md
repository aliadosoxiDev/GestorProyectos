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

## Pendiente

- Comprobarlo en producción con un pedido real: al publicarlo solo se verificó el despliegue.
- Medir con otro expediente.
- Decidir si va también al chat personal, después de ver cómo lo usa el equipo en los proyectos.
