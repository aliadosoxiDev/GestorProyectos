# 2026-12 Una solicitud de cotización perdió condiciones al cambiar de versión

**Fecha:** 29 y 30 de diciembre de 2026, en producción con DeepSeek, chat de Formulación. Encontrado al leer las trazas.
**Estado:** corregido en el código. Falta verlo en producción con un pedido real. El documento del equipo no se tocó.

## Qué pasó

El equipo pidió términos de referencia para que varias empresas cotizaran los mismos estudios. La versión que Hugo dejó
el 30 de diciembre tenía estas fallas:

1. **Faltaban condiciones pedidas.** No decía que se cotiza a nombre del proyecto ni la vigencia mínima de 12 meses.
2. **No coincidía con su Excel.** El Excel pide un plazo máximo de 120 días y el documento lo dejaba para el contrato.
3. **Listaba 43 de los 55 ítems.** Los 12 de geotecnia solo estaban en el Excel, y Hugo afirmó que estaban todos.
4. **Los datos generales salían dos veces.**
5. **Citaba ocho veces un PDF del expediente** que el oferente no tiene.

Además, Hugo dijo que había cambiado una fila que seguía igual. La corrigió dos turnos después y lo contó.

## Causa

- **Dos documentos paralelos en el mismo chat.** Había un prepliego y, más nueva, una solicitud con las condiciones de
  la biblioteca. Al pedir las tildes del «último prepliego», Hugo siguió sobre ese y después lo renombró como solicitud.
  Nada le avisó que la otra versión traía más.
- **La edición no decía qué cambió.** Hugo escribió en `ficha`, que en ese documento no existía, creyendo que era la
  tabla de la sección 1. La herramienta agregó la tabla y contestó sin error.
- **El filtro de lo externo no buscaba nombres de archivos.**

## Qué se hizo

- `editarDocumento` devuelve lo que cambió y las secciones que siguen iguales, comparando las dos versiones.
- Avisa de tablas repetidas y de archivos nombrados en un documento externo.
- Al leer o cambiar un documento, avisa si en el chat hay otro parecido y más reciente, con sus secciones.

Cómo funciona está en [Documentos de Hugo](../producto/documentos-de-hugo.md#repaso-después-de-un-cambio).

## Qué queda por fuera

- Nada compara el documento con su Excel. Las fallas 2 y 3 pueden repetirse.
- Los avisos dependen de que Hugo les haga caso. Hay que mirar en las trazas si los corrige.
- Las cotizaciones anteriores y los códigos internos de las empresas no se detectan: no tienen una forma fija.

## Para la próxima

- «Sin error» se lee como «quedó como lo pedí». Una edición tiene que devolver qué cambió.
- Una versión nueva no siempre viene de la anterior. Antes de seguir sobre un archivo, hay que mirar si hay otro.
