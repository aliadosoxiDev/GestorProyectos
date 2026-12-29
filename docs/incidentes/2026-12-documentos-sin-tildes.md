# Un prepliego y su Excel salieron sin tildes ni eñes

**Fecha:** reportado y diagnosticado el 2026-12-29
**Entorno:** producción (DeepSeek V4.1 Flash en DeepInfra)
**Impacto:** el prepliego y el cuadro de cotización del CDITI, SENA Dosquebradas, que van a proveedores.

## Síntoma

El PDF y el Word decían «disenios», «areas», «comparacion» e «item». El título, el subtítulo y el mensaje del
chat del mismo turno estaban bien escritos.

## Causa

El modelo escribió así los argumentos de la herramienta. No fue la letra del PDF, la codificación ni una limpieza
del código: las trazas de Langfuse ya traen el texto sin tildes, y quitarle la eñe a «diseños» da «disenos», no
«disenios».

| Llamada, 29 de diciembre | Palabras | Tildes y eñes por cada 100 palabras |
|---|---|---|
| `generarDocumento`, 10:17 a. m. | 2.200 | 0,1 |
| `generarExcel`, 10:17 a. m. | 1.213 | 0,0 |
| `editarDocumento`, 10:35 a. m. | 755 | 11,0 |
| `generarDocumento`, 10:47 a. m. | 1.035 | 11,9 |
| `generarExcel`, 10:47 a. m. | 1.333 | 0,0 |

- **Es todo o nada, y ocasional.** Entre el 20 y el 29 de diciembre hubo 12 `generarDocumento`: 11 traen entre 8 y
  13 tildes por cada 100 palabras y uno casi ninguna. No se sabe qué lo dispara.
- **Se contagia.** El Excel de las 10:47 se escribió después de leer el de las 10:17 y lo copió sin tildes. La edición
  de las 10:35 escribió bien lo nuevo y dejó mal las secciones que no tocó.
- Nada revisaba la ortografía antes de entregar.

## Solución

`restituirTildes` revisa el texto antes de armar el archivo. Ver
[documentos de Hugo](../producto/documentos-de-hugo.md). Las instrucciones también lo piden, pero no bastan: el
modelo ya escribía en español formal casi siempre.

Se probó con las dos llamadas malas de producción contra DeepSeek en DeepInfra, tres veces cada una:

| Archivo | Palabras malas reconocidas, antes y después | Tiempo |
|---|---|---|
| Prepliego | 160 y 0 | 4,5 a 4,8 s |
| Cuadro de cotización | 106 y 0 | 4,9 a 5,4 s |

Ninguna cifra, signo ni espacio cambió. Al leer el resultado quedó una palabra sin su tilde: «portico».

## Lo que queda abierto

- Los archivos ya entregados siguen mal hasta que alguien le pida a Hugo generarlos o editarlos de nuevo.
- Un nombre de persona o de empresa dentro de un párrafo puede recibir una tilde. Los de las firmas del chat no se tocan.
- Los archivos de `ejecutarCodigo` no se revisan.
- No se midió cuántas veces ocurre con la instrucción nueva. El registro dice `restituir-tildes` cada vez que corrige.

## Lo que enseñó

- **Lo que se puede comprobar en código no se deja solo en las instrucciones.**
- **Un corrector con modelo necesita un límite en código.** Aquí solo puede cambiar tildes y eñes.
