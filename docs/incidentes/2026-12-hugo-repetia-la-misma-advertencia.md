# Hugo cerró cinco respuestas con la misma advertencia, tres después de que el equipo la explicó

**Fecha:** 2026-12-29, encontrado ese día al revisar las trazas de Langfuse
**Entorno:** producción
**Impacto:** el chat del proyecto del SENA de Dosquebradas

## Síntoma

El equipo pidió términos de referencia para cotizar estudios y diseños. Hugo cerró cinco respuestas con "Ojo: los
estudios y diseños no están en los componentes de la ficha". Tras la segunda, el equipo explicó que justo eso
buscaba: cotizarlos para pedir autorización de invertir en ellos. Hugo lo repitió tres veces más.

## Causa

`RECORDATORIO_TURNO` pedía la línea en cada respuesta: "Esa línea va siempre, aunque la respuesta sea corta". Se
escribió así porque Hugo repetía cotizaciones de cosas fuera de la ficha sin decirlo (ver
[Hugo retomaba mal otro chat](2026-12-hugo-retomaba-mal-otro-chat.md)). El recordatorio va al final de cada
turno, así que pesó más que la regla de no repetir lo ya dicho.

## Solución

La línea va una sola vez por chat. Si Hugo ya la dijo o el equipo explicó por qué va, trabaja con esa decisión.

Se midió con DeepSeek y el caso `aviso-de-ficha-ya-explicado` de `test/fixtures/chat-seguido-risaralda.json`, sobre
el proyecto local vigente. Antes repitió el aviso en 3 de 3 respuestas. Ahora, en 0 de 3. No se volvió a medir que
el aviso siga saliendo la primera vez: el proyecto de esos casos ya no está en la base local.

## Lo que enseñó

- **Una regla con "siempre" necesita decir cuándo se calla.** Se midió que el aviso apareciera, no cuántas veces.
