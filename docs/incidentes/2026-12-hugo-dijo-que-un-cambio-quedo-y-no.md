# 2026-12 Hugo dijo que unas barras habían quedado verdes y seguían grises

**Fecha:** 28 de diciembre de 2026, en local con Qwen4 35B, hilo de Ideación. Se repitió al medir con DeepSeek.
**Estado:** corregido y publicado el mismo día. Falta un pedido real en producción.

## Qué pasó

Daniel pidió en verde las barras de un cronograma en PDF. Hugo contestó «las barras del cronograma ahora van en
verde» y entregó un PDF con las barras grises, igual al anterior.

## Causa

1. **No había cómo hacerlo.** La app dibujaba `\cronograma` con el color fijo y ningún campo lo cambiaba.
2. **La herramienta decía que sí.** La primera edición dejó la fuente idéntica y salió como archivo nuevo. La segunda
   agregó un estilo que compila y no toca la figura. Las dos volvieron sin error ni aviso.
3. **Hugo no veía la página.** Que compilara era su única señal.
4. **Lo falso se quedó guardado.** Al medir con DeepSeek, 2 de 7 veces volvió a entregar el PDF gris como verde: la
   fuente conservaba el estilo sin efecto, y el mensaje del otro chat decía que ya estaba.

## Qué se hizo

- El cronograma acepta colores, y Hugo puede escribir el documento entero.
- Una edición sin efecto se rechaza, igual que un estilo que no cambia la figura.
- Otro modelo mira cada PDF y lo compara con lo que escribió el equipo, no con lo que Hugo cree que hizo.
- `entregarArchivo` mira también un PDF de antes. Un aviso en texto no bastó: siguió pasando 1 de 5 veces. Con la
  revisión en el código, 8 de 8 salieron verdes.
- El servicio LaTeX ya no devuelve una lista de errores vacía cuando falla el paso a PDF. Hugo le había echado la culpa a
  la letra.

## Para la próxima

- Una herramienta que no hizo nada tiene que decirlo. «Sin error» se lee como «quedó».
- La fuente y los mensajes anteriores dicen lo que se intentó, no lo que se ve.
- Lo que tiene que cumplirse siempre va en el código. En las instrucciones se cumple casi siempre.

Cómo funciona hoy está en [Documentos de Hugo](../producto/documentos-de-hugo.md#latex-propio) y las mediciones en
[el registro del LaTeX propio](../archivo/2026-12-latex-propio-de-hugo.md).
