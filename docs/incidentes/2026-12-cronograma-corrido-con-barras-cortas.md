# Un cronograma corrido perdió tres hojas y dejó cortas las barras

**Fecha:** 30 de diciembre de 2026, diagnosticado el 31
**Entorno:** producción (DeepSeek V4.1 Flash en DeepInfra)
**Impacto:** el cronograma de un proyecto, que el equipo tuvo que corregir en dos de sus cuatro mensajes.

## Síntoma

El equipo pidió correr un cronograma con dos fechas: la fiducia y el contrato de gerencia desde el 14 de diciembre.

- La contratación de la gerencia quedó en noviembre.
- La gerencia dura 14 meses y su barra terminó en enero de 2028. Debía llegar al 13 de febrero.
- La respuesta dijo que las duraciones quedaron intactas, y tres actividades quedaron más cortas.
- El archivo perdió tres de las cuatro hojas del original.

## Causa

Todo eso eran instrucciones, y nada comparaba el archivo con lo pedido. Con las reglas del 31 de diciembre las hojas se
conservan, pero la barra siguió corta en 4 de 9, y tres redacciones no lo arreglaron
([los números](../operaciones/eval-chat.md#cronogramas-que-ya-existen)).

## Solución

El código compara el Excel con su original y con las fechas del equipo antes de entregarlo
(`src/features/expediente/domain/revision-de-libro.ts`). Si no cuadra, no se entrega y Hugo lo corrige. Qué revisa está en
[Documentos de Hugo](../producto/documentos-de-hugo.md#plazos-y-cronogramas).

## Lo que queda abierto

- **Una fecha que Hugo no declare no se compara.** El código exige que declare alguna, no que estén todas.
- **Las fechas que chocan con un plazo legal** siguen siendo una instrucción.
- Lo que el equipo ya tiene descargado sigue igual hasta volver a pedirlo.

## Lo que enseñó

- **Si tres redacciones no arreglan un error, lo que falta es un control.**
- **Un control que no puede leer un archivo tiene que decirlo.** La primera versión dejaba pasar 23 de 122 sin avisar.
