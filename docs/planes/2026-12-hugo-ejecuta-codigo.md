# Hugo ejecuta código: piloto en Ideación y Estructuración con Docker local

**Estado:** piloto en local. En producción Hugo no tiene la herramienta.

## Qué hace

`ejecutarCodigo` (`src/features/proyectos/server/herramienta-codigo.ts`) recibe un script de Python y los
nombres de los archivos. Copia los originales del expediente, y de un PDF o un Word también el texto
extraído, y devuelve lo que imprime el script o su error para que Hugo lo corrija. Un `.xlsx` que
el script deje en `salida/` queda como descarga. `calcularTablasExpediente` y `cruzarTablasExpediente`
siguen siendo la primera opción, porque avisan de filas ambiguas o sin pareja.

Está en los hilos de Ideación (antes y después de tener idea) y de Estructuración. La generación de
la idea, el validador y los hilos de Formulación no la usan. En Ideación, las cifras que calcula un script
quedan como cuentas de la idea y el validador las reconoce (`cifrasDeCodigo` en
`src/features/ideacion/domain/calculos.ts`). Un número que ya venía escrito en el código no cuenta.

## Aislamiento

Cada ejecución abre un contenedor nuevo (`src/lib/codigo/ejecutor.ts`) y lo borra al terminar: sin
red, sin variables de entorno, sin carpetas montadas, sin root, con el sistema en solo lectura,
2 GB de memoria y 60 segundos. `pnpm codigo:seguridad` lo comprueba contra Docker real. La app
rechaza `CODIGO_IMAGEN` en Vercel.

## Cómo se prende

1. `pnpm codigo:construir`
2. `CODIGO_IMAGEN=gestor-proyectos-codigo` en `.env.local` y reiniciar `pnpm dev`.

## Medición del 2026-12-23 en Estructuración

DeepSeek V4.1 Flash en DeepInfra, esfuerzo por defecto, expediente de Risaralda (222 documentos). Son
12 preguntas con 3 repeticiones: las 8 de `test/fixtures/chat-codigo-risaralda.json` y 4 de
`test/fixtures/chat-expediente-risaralda.json`.

| | Sin código | Con código |
|---|---|---|
| Correctas | 34 de 36 | 36 de 36 |
| Segundos por turno (promedio y máximo) | 24 y 87 | 13 y 34 |
| Tokens de entrada | 277.413 | 217.757 |
| Tokens de salida | 4.097 | 1.944 |

- Uno de los dos fallos sin código es del calificador: Hugo dijo «radioenlace» y el caso espera
  «Radio». El otro es real: contó 15 sedes en rojo con equipos y son 10.
- La diferencia de aciertos es de una corrida, muy poca para afirmar que Hugo acierta más. Lo
  claro es el tiempo: la mediana de matrícula rural pasó de 84 a 7 segundos.
- En las cuatro preguntas simples no usó código en ninguna corrida.
- Todas las preguntas son del mismo expediente y sobre hojas ordenadas, con un código DANE por sede.

## Medición del 2026-12-23 en Ideación

Mismo modelo y expediente, con `--fase ideacion`: 5 preguntas con 2 repeticiones. Con y sin código
acertó 10 de 10. El turno bajó de 35 a 15 segundos en promedio, y los tokens de salida de 5.956 a 2.010.

## Excel a la medida y revisión de un presupuesto, 2026-12-23

En Ideación, con DeepSeek, sobre una base temporal. Los datos de los Excel se compararon fila por
fila con los originales.

| Pedido | Resultado |
|---|---|
| Consolidado por municipio | 2 de 2, 12 municipios y total sin errores |
| Resumen y una hoja por municipio | 306 sedes bien en los 2, pero con fórmulas malas en el resumen de los 2 |
| Sedes verdes con equipos y sin mueble | 2 de 2, 55 sedes sin errores y en orden |
| Presupuesto corregido con diferencias | 2 de 2, 65 ítems y total sin errores |

Cada Excel tardó entre 31 y 72 segundos. En dos de los ocho pedidos Hugo llamó a `editarFicha` sin que se lo
pidieran. Con una regla nueva en `REGLA_CODIGO` bajó, pero no desapareció: volvió a pasar una vez, para
corregir la nota de una fuente.

### Los datos se veían bien y las fórmulas no

La primera revisión miró los valores guardados. Una traza de Qwen mostró que eso no basta: la hoja decía
1.182 estudiantes y su fórmula sumaba la columna de al lado, así que Excel mostraría 538 al recalcular. Al
recalcular los archivos anteriores, 2 de los 8 de DeepSeek tenían el mismo tipo de error: el resumen
sumaba también la fila de total de cada hoja y daba el doble.

Tampoco bastó una regla para el código DANE: 3 de 6 archivos titularon como código de la sede el de la
institución. Por eso `corredor.py` comprueba cada Excel antes de entregarlo:

- Lo recalcula con LibreOffice, y no sale si una fórmula no da el valor guardado.
- No sale si una columna de código DANE repite el código en sedes distintas.

Hugo recibe las celdas o columnas malas y lo corrige en el mismo turno. El recálculo tarda cerca de un segundo
por archivo. LibreOffice sube la imagen de 536 MB a 1,14 GB.

Con los dos controles, el pedido de una hoja por municipio salió bien en 4 de 4 con DeepSeek (47 a 76
segundos) y en 2 de 2 con Qwen local (unos 4 minutos): 306 sedes, matrícula, equipos y códigos correctos.

El presupuesto es de prueba, ordenado, con 65 ítems y 8 errores puestos a propósito. Con código Hugo
encontró los 8 y dio bien los valores en 3 de 3. Sin código lo hizo en 1 de 3: en una no vio un ítem
mal multiplicado y en otra dio mal el IVA y el total corregidos.

## Pendiente

- Medir con otro expediente, con hojas desordenadas y un presupuesto real. Con el modelo local solo se midió un pedido de Excel.
- Decidir dónde corre en producción: Vercel Sandbox (revisar antes las condiciones del plan sobre
  uso y entrenamiento con el contenido) o un servicio propio. Solo cambia `ejecutarPython`.
- Llevarlo a los demás chats si se mantiene la mejora.
