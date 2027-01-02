# Hugo busca por palabras, sin embeddings

**Fecha:** 1 de enero de 2027.

## Contexto

`buscarEnReferencia` y `buscarEnExpediente` ordenan con BM25 y grupos de conceptos
(`src/lib/ai/recuperacion.ts`), y `buscarCatalogoDnp` con un puntaje propio por palabras. Desde
diciembre de 2026 existía además un reordenamiento opcional de los 24 mejores con un servicio de
embeddings (`EMBEDDINGS_URL`). Nunca se configuró en producción.

Se midió si convenía tener vectores de todos los fragmentos y fusionarlos con la búsqueda por
palabras. Las trazas de diciembre mostraron algo que las preguntas de la evaluación no tenían en
cuenta: Hugo no busca con las palabras del equipo. Traduce el pedido a las de la norma
("certificado de sostenibilidad", "riesgo no mitigable").

## Qué se midió

bge-m3 en local, fusión por rangos (RRF, k = 20) entre los 100 primeros de cada lista en la
biblioteca y los 50 en el catálogo. Aciertos entre los 8 primeros:

| Prueba | Preguntas | Palabras | Solo vectores | Fusión |
| --- | --- | --- | --- | --- |
| Biblioteca, búsquedas reales de Hugo | 23 | 91 % | 78 % | 96 % |
| Biblioteca, lenguaje de persona | 16 | 38 % | 56 % | 50 % |
| Catálogo del DNP, búsquedas reales de Hugo | 5 | 100 % | 100 % | 100 % |
| Catálogo del DNP, lenguaje de persona | 30 | 40 % | 43 % | 57 % |

Antes de medir se fijó como mínimo que la fusión ganara 8 puntos sin empeorar el primer resultado.
En la biblioteca ganó 7,7, y en las búsquedas reales eso es una pregunta de 23. En el catálogo ganó
14, pero toda la ventaja sale de preguntas inventadas: con las reales ya se acertaba siempre.
"Motoniveladora" no encontró "Banco de maquinaria dotado" con ninguna de las tres.

El reordenamiento que existía se había medido en diciembre con las 22 preguntas de formuladores:
73 % entre los 8 primeros, igual que sin él, y 27 % en el primero frente a 32 %. Con esas mismas
preguntas la fusión llegó a 82 %.

Límites: son pocas preguntas, y las respuestas se fijaron buscando palabras en los textos, lo que
favorece a BM25. Se midió si aparece el pasaje, no si Hugo contesta mejor. El expediente no se midió.

## Decisión

- No se guardan vectores ni se llama a un servicio de embeddings.
- Se quitó el reordenamiento opcional y sus variables de entorno.
- Las preguntas quedaron en `test/fixtures/consultas-recuperacion.ts` y
  `test/fixtures/consultas-catalogo-dnp.ts`, con mínimos que corren en `pnpm test`.
  `pnpm eval:recuperacion` muestra el detalle.

## Cuándo reconsiderarlo

Si las trazas muestran que Hugo dice que algo no está en el expediente o en la biblioteca y sí
estaba, porque lo buscó con otras palabras. Se empieza por medir esos casos. En el expediente de
Risaralda serían 13.458 vectores, unos 55 MB con 1.024 dimensiones, que cuentan en el límite de
la base.
