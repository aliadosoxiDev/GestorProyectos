# Matriz de riesgos que sustenta el rubro contingente

En Reconstrucción, el porcentaje del rubro contingente sale del Anexo 7 del Manual OXI-R (matriz de
valoración de riesgos) y no de un número escrito a mano. Hugo valora los riesgos al armar el
presupuesto, el código hace las cuentas y el equipo descarga el anexo lleno. En la modalidad ordinaria
no hay matriz y el porcentaje lo propone Hugo, como antes.

## Quién decide qué

- **El anexo** fija los 18 eventos y las 9 familias de costos
  (`src/features/presupuesto/domain/riesgos.ts`).
- **Hugo** decide el tratamiento de cada evento (no aplica, cubierto o contingente), su probabilidad e
  impacto, la razón con la acción y el responsable, y los supuestos de cada familia.
- **El código** calcula. Un supuesto es una cifra del presupuesto por una cantidad: el 5 % de los
  portátiles, dos meses más de interventoría. Un valor suelto solo se acepta si lo trae un documento del
  expediente.

Por eso el presupuesto guarda supuestos y no valores (`riesgos`, en `src/db/schema/presupuestos.ts`): si
el equipo cambia un precio, el costo eventual y el contingente cambian con él.

## Las cuentas

El anexo y el presupuesto usan bases distintas para el mismo valor en pesos:

| Dónde | Base |
|---|---|
| Porcentaje central del Anexo 7 | Presupuesto sin contingente, con transversales y gravamen |
| `porcentajeContingente` y tope del 10 % | Costos directos, con el [AIU de la obra](presupuesto.md#aiu-de-la-obra) |

`sustentarContingente` pone en el presupuesto la suma de las familias, sin pasar del tope. No toca el
porcentaje que escribió el equipo o que trae el expediente.

## Cuándo avisa

- `matriz_incompleta`: falta valorar un evento, estimar una familia o una cifra del presupuesto de la que
  depende un supuesto. Mientras tanto queda el porcentaje que había.
- `contingente_sin_sustento`: la matriz y el presupuesto no coinciden, porque el equipo fijó otro valor o
  porque los riesgos pasan del 10 %.

Un supuesto que cita una cifra que no existe se descarta y su familia queda por estimar. No se suma lo que
quede, porque el total saldría corto sin que nadie lo note. Si Hugo estima el costo de una familia y da sus
eventos por cubiertos, ese costo no entra y queda dicho en las observaciones.

Si Hugo escribe el nombre de la cifra en vez del código, vale solo cuando es el nombre exacto de una sola.
Una respuesta que deja a contingente una familia sin su costo se rechaza y el paso se repite.

## El paso en la corrida

`valorar-riesgos`, en `src/inngest/functions/armar-presupuesto.ts`, va después de los precios y el
cronograma. Si falla, el presupuesto se guarda igual con la matriz anterior y una observación. Hugo nombra
las cifras con un código corto (B1, B2) por lo que pasó con los
[identificadores largos](../incidentes/2026-12-precios-perdidos-por-el-identificador.md).

Se probó con un presupuesto ficticio de mobiliario, en Qwen4 35B local y en DeepSeek V4.1. De ahí salen tres
reglas que no se deben quitar: el mínimo de 18 eventos y `reasoning` (sin ellos DeepSeek respondió la matriz
vacía), y que cada cifra por mes o de personal sirva solo en su familia (Qwen calculó un mes de gerencia con
todo su personal).

## El archivo

*Matriz de riesgos*, en las descargas del presupuesto, llena el Anexo 7 vigente de la biblioteca
(`src/features/presupuesto/server/excel-riesgos.ts`). Quedan para el equipo el ID MGA y el responsable del
diligenciamiento. Las fórmulas se conservan con su valor ya calculado, para que se lea bien en la vista
protegida de Excel.

## Límites

- Los supuestos son de Hugo y el equipo debe revisarlos. En la página no se editan uno por uno: se cambia
  el porcentaje, se vuelve a armar con otras preferencias o se corrige el Excel.
- Si la ART cambia las filas del anexo hay que actualizar `riesgos.ts`. La prueba compara contra la copia de
  `test/archivos/`, no contra la versión que se sincronice después.
